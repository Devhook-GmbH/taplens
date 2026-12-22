import { type CSSProperties, type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';

export interface SelectOption<T extends string> {
  readonly value: T;
  readonly label: string;
  /** BCP 47 tag when the label is in another language (language names). */
  readonly lang?: string;
}

export interface SelectProps<T extends string> {
  readonly label: string;
  readonly value: T;
  readonly options: readonly SelectOption<T>[];
  readonly onChange: (value: T) => void;
  /** Every explicit choice, the current value included (`onChange` fires only on a change). */
  readonly onPick?: (value: T) => void;
  /** `field`: label above a full-width control. `pill`: compact filter pill reading "Label: value". */
  readonly variant?: 'field' | 'pill';
  /** Keeps the label for assistive tech only (`field`). */
  readonly hideLabel?: boolean;
  readonly disabled?: boolean;
  /** Highlights a pill whose filter is applied. */
  readonly active?: boolean;
  readonly className?: string;
}

const cx = (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(' ');
const TYPEAHEAD_MS = 500;
const LIST_MAX = 256;

/**
 * Where the popup goes: fixed to the viewport (never clipped by a scrolling table or a dialog), below
 * the control, or above it when there is clearly more room there.
 */
const placeList = (anchor: DOMRect): CSSProperties => {
  const below = window.innerHeight - anchor.bottom - 8;
  const above = anchor.top - 8;
  const up = below < Math.min(LIST_MAX, 160) && above > below;
  return {
    left: Math.max(8, Math.min(anchor.left, window.innerWidth - anchor.width - 8)),
    minWidth: anchor.width,
    maxHeight: Math.max(120, Math.min(LIST_MAX, up ? above : below)),
    ...(up ? { bottom: window.innerHeight - anchor.top + 4 } : { top: anchor.bottom + 4 }),
  };
};

/**
 * Select-only combobox (WAI-ARIA APG): a focusable combobox with a popup listbox. Arrow keys,
 * Home/End, PageUp/PageDown and type-ahead move the active option; Enter, Space, Tab or a click pick
 * it; Escape closes without changing anything; focus never leaves the combobox. Styled with tokens,
 * so it follows the light and dark themes (native `<select>` popups do not).
 */
export const Select = <T extends string>({
  label,
  value,
  options,
  onChange,
  onPick,
  variant = 'field',
  hideLabel = false,
  disabled = false,
  active = false,
  className,
}: SelectProps<T>) => {
  const id = useId();
  const labelId = `${id}-label`;
  const listId = `${id}-list`;
  const optionId = (index: number) => `${id}-option-${index}`;
  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(selectedIndex);
  const [place, setPlace] = useState<CSSProperties>({});
  const combobox = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const selected = options.find((o) => o.value === value);

  // Keeps the active option visible by scrolling the list itself: scrollIntoView would also scroll
  // the page around the popup.
  useEffect(() => {
    const box = list.current;
    const option = document.getElementById(`${id}-option-${current}`);
    if (!open || !box || !option) return;
    if (option.offsetTop < box.scrollTop) box.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = option.offsetTop + option.offsetHeight - box.clientHeight;
  }, [open, current, id]);

  // The fixed popup follows its control when the page scrolls or resizes (a stray wheel turn, or
  // assistive tech scrolling content into view, must not close it); it closes only once the
  // control has left the viewport. Scrolling the list itself changes nothing.
  useEffect(() => {
    if (!open) return;
    const follow = (event: Event) => {
      if (event.target instanceof Node && list.current?.contains(event.target)) return;
      const anchor = combobox.current?.getBoundingClientRect();
      if (!anchor || anchor.bottom < 0 || anchor.top > window.innerHeight) setOpen(false);
      else setPlace(placeList(anchor));
    };
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  }, [open]);

  const show = (index = selectedIndex) => {
    setCurrent(Math.min(Math.max(index, 0), options.length - 1));
    if (combobox.current) setPlace(placeList(combobox.current.getBoundingClientRect()));
    setOpen(true);
  };
  const pick = (index: number) => {
    const option = options[index];
    setOpen(false);
    if (!option) return;
    onPick?.(option.value);
    if (option.value !== value) onChange(option.value);
  };

  /** Next option whose label starts with what was typed (repeated letter cycles through matches). */
  const typeahead = (key: string, from: number) => {
    const now = Date.now();
    const text = now - typed.current.at > TYPEAHEAD_MS ? key : typed.current.text + key;
    typed.current = { text, at: now };
    const needle = text.toLocaleLowerCase();
    const cycling = needle.split('').every((c) => c === needle[0]);
    const start = cycling || text.length === 1 ? from + 1 : from;
    for (let step = 0; step < options.length; step++) {
      const index = (start + step) % options.length;
      const name = options[index]?.label.toLocaleLowerCase() ?? '';
      if (name.startsWith(cycling ? needle.slice(0, 1) : needle)) return index;
    }
    return -1;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const last = options.length - 1;
    const printable = event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) show();
      else if (event.key === 'Home') show(0);
      else if (event.key === 'End') show(last);
      else if (printable) {
        const index = typeahead(event.key, selectedIndex);
        show(index >= 0 ? index : selectedIndex);
      } else return;
      event.preventDefault();
      return;
    }
    switch (event.key) {
      case 'ArrowDown':
        setCurrent(Math.min(current + 1, last));
        break;
      case 'ArrowUp':
        if (event.altKey) pick(current);
        else setCurrent(Math.max(current - 1, 0));
        break;
      case 'Home':
        setCurrent(0);
        break;
      case 'End':
        setCurrent(last);
        break;
      case 'PageDown':
        setCurrent(Math.min(current + 10, last));
        break;
      case 'PageUp':
        setCurrent(Math.max(current - 10, 0));
        break;
      case 'Enter':
      case ' ':
        pick(current);
        break;
      case 'Escape':
        // Closes the list only: a surrounding dialog or drawer stays open.
        event.stopPropagation();
        setOpen(false);
        break;
      case 'Tab':
        pick(current);
        return; // focus moves on as usual
      default: {
        if (!printable) return;
        const index = typeahead(event.key, current);
        if (index >= 0) setCurrent(index);
      }
    }
    event.preventDefault();
  };

  const pill = variant === 'pill';
  return (
    <div
      className={cx('relative', pill ? 'inline-block' : 'grid grid-cols-[minmax(0,1fr)] gap-1', className)}
    >
      {!pill && (
        // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: like a <label>, a click focuses the combobox (keyboard users focus it directly).
        <span
          id={labelId}
          onClick={() => combobox.current?.focus()}
          className={cx('text-xs text-ink-300', hideLabel && 'sr-only')}
        >
          {label}
        </span>
      )}
      <div
        ref={combobox}
        role="combobox"
        tabIndex={disabled ? -1 : 0}
        aria-labelledby={labelId}
        aria-controls={listId}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-disabled={disabled || undefined}
        aria-activedescendant={open ? optionId(current) : undefined}
        onClick={() => {
          if (disabled) return;
          if (open) setOpen(false);
          else show();
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
        className={cx(
          'flex cursor-pointer items-center justify-between gap-2 text-sm transition duration-200 ease-lens select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lens-400',
          pill
            ? cx(
                'min-h-10 rounded-full border px-3.5 pointer-coarse:min-h-11',
                active
                  ? 'border-lens-400/50 bg-lens-400/12 text-ink-50'
                  : 'border-ink-50/12 bg-ink-900 text-ink-200 hover:border-ink-50/25',
              )
            : 'min-h-11 w-full rounded-xl border border-ink-50/12 bg-ink-800 px-3 text-ink-50 hover:border-ink-50/25',
          disabled && 'cursor-not-allowed opacity-60',
        )}
      >
        <span className="min-w-0 truncate">
          {pill && (
            <span className="text-ink-300">
              <span id={labelId}>{label}</span>:{' '}
            </span>
          )}
          <span lang={selected?.lang} className={pill ? 'font-medium' : undefined}>
            {selected?.label ?? ''}
          </span>
        </span>
        <svg
          viewBox="0 0 16 16"
          className={cx('size-3.5 shrink-0 text-ink-300 transition-transform', open && 'rotate-180')}
          aria-hidden="true"
        >
          <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      </div>
      {/* Rendered only while open: a collapsed combobox may reference it (APG, axe). */}
      {open && (
        <div
          ref={list}
          style={place}
          id={listId}
          role="listbox"
          aria-labelledby={labelId}
          tabIndex={-1}
          className="fixed z-50 overflow-y-auto rounded-xl border border-ink-50/12 bg-ink-900 p-1 shadow-float"
        >
          {options.map((option, index) => (
            // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/useFocusableInteractive: APG activedescendant pattern: focus stays on the combobox, which handles the keys.
            <div
              key={option.value}
              id={optionId(index)}
              role="option"
              lang={option.lang}
              aria-selected={option.value === value}
              onMouseDown={(event) => event.preventDefault()} // keep focus on the combobox
              onMouseMove={() => setCurrent(index)}
              onClick={() => pick(index)}
              className={cx(
                'flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 text-sm whitespace-nowrap',
                index === current ? 'bg-ink-700 text-ink-50' : 'text-ink-100',
              )}
            >
              {option.label}
              {option.value === value && (
                <svg viewBox="0 0 16 16" className="size-3.5 shrink-0 text-lens-400" aria-hidden="true">
                  <path
                    d="m3.5 8.5 3 3 6-7"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
