import { formatDisplayName } from '@taplens/shared/formats';
import { interpolate, LOCALE_TAGS, type Locale } from '@taplens/shared/i18n';
import { MAX_CUSTOM_ARCHETYPE_NAME, OTHER_ARCHETYPE_ID } from '@taplens/shared/other-archetype';
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { LensIcon } from '../icons/LensIcon';
import { type OverlayLabels, overlayLabels } from './i18n';
import type { PanelSize, Point } from './position';
import type { DeckBadge, DrawsUnavailableReason, OverlayViewModel } from './types';
import { useOverlayPosition } from './use-overlay-position';

export interface OverlayProps {
  readonly model: OverlayViewModel;
  readonly locale?: Locale;
  readonly labels?: OverlayLabels;
  /** Controlled collapsed state. Omit to let the component manage it. */
  readonly collapsed?: boolean;
  readonly defaultCollapsed?: boolean;
  readonly onCollapsedChange?: (collapsed: boolean) => void;
  /**
   * `fixed` floats over the page and can be dragged (extension); `contained` does the same inside its
   * positioned parent, clamped to that box (landing demo); `inline` flows in the page, static.
   */
  readonly placement?: 'fixed' | 'contained' | 'inline';
  /** Controlled top-left position (`fixed`, `contained`); `null` = default bottom-right anchor. */
  readonly position?: Point | null;
  /** The player moved the overlay (drag, arrow keys, collapse ⇄ expand) or reset it (`null`). */
  readonly onPositionChange?: (position: Point | null) => void;
  /** Controlled size of the expanded panel (`fixed`, `contained`): the sides the player drew; `null` = default. */
  readonly size?: PanelSize | null;
  /** The player resized the panel by an edge or corner, or reset it (`null`). */
  readonly onSizeChange?: (size: PanelSize | null) => void;
  /** Opens the player's dashboard: the header logo becomes a link to it (extension only). */
  readonly onOpenDashboard?: () => void;
  /** The player picked the opponent archetype in the post-match question. */
  readonly onConfirmArchetype?: (archetypeId: string) => void;
  /** The player skipped the post-match question. */
  readonly onDismissConfirm?: () => void;
  /** The player named the opponent's unlisted deck in the post-match question (ADR-0045). */
  readonly onNameArchetype?: (name: string) => void;
  /** The player corrected the archetype during the match (`null` = back to the estimate). */
  readonly onOverrideArchetype?: (archetypeId: string | null) => void;
  /** The player named an unlisted opponent deck during the match ("Other…", ADR-0055). */
  readonly onNameOverride?: (name: string) => void;
}

const cx = (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(' ');
const ring = 'focus-visible:outline-2 focus-visible:outline-lens-400';
const iconButton = cx(
  'grid size-8 shrink-0 cursor-pointer place-items-center rounded-full pointer-coarse:size-11 text-ink-300 transition duration-200 ease-lens hover:bg-ink-50/6 hover:text-ink-50',
  ring,
);
const formatName = formatDisplayName;
/** Clicks of one multi-click on the header logo (longer than any system double-click interval). */
const REPEAT_CLICK_MS = 1000;

/** Resize handles: four edges and four corners, inside the panel's border (it clips overflow). */
const HANDLES = {
  n: 'inset-x-3 top-0 h-1.5 cursor-ns-resize pointer-coarse:h-3',
  s: 'inset-x-3 bottom-0 h-1.5 cursor-ns-resize pointer-coarse:h-3',
  e: 'inset-y-3 right-0 w-1.5 cursor-ew-resize pointer-coarse:w-3',
  w: 'inset-y-3 left-0 w-1.5 cursor-ew-resize pointer-coarse:w-3',
  ne: 'top-0 right-0 size-3 cursor-nesw-resize pointer-coarse:size-6',
  sw: 'bottom-0 left-0 size-3 cursor-nesw-resize pointer-coarse:size-6',
  nw: 'top-0 left-0 size-3 cursor-nwse-resize pointer-coarse:size-6',
  se: 'right-0 bottom-0 size-3 cursor-nwse-resize pointer-coarse:size-6',
} as const;

/**
 * In-game overlay. Collapses to a single 48px lens button so it never covers the board: zero clutter
 * by default, full detail one click (or Esc) away. Expanded, two columns: the player's deck and odds
 * on the left (lens), the opponent on the right (flare), stacked in one column under 460 px. With
 * `placement="fixed"` the header and the pill drag it anywhere (4 px threshold, clamped 8 px inside
 * the viewport), arrow keys nudge it, and any edge or corner resizes it; released smaller than
 * 240×150 px it collapses to the pill (and reopens at its last usable size). `contained` behaves the
 * same within its positioned parent (the landing's browser frame): it never leaves that box.
 */
export const Overlay = ({
  model,
  locale = 'en',
  labels = overlayLabels[locale],
  collapsed: collapsedProp,
  defaultCollapsed = false,
  onCollapsedChange,
  placement = 'fixed',
  position: positionProp,
  onPositionChange,
  size: sizeProp,
  onSizeChange,
  onOpenDashboard,
  onConfirmArchetype,
  onDismissConfirm,
  onNameArchetype,
  onOverrideArchetype,
  onNameOverride,
}: OverlayProps) => {
  const [collapsedState, setCollapsedState] = useState(defaultCollapsed);
  const collapsed = collapsedProp ?? collapsedState;
  const panelId = useId();
  const hintId = useId();
  const percent = useMemo(
    () => new Intl.NumberFormat(LOCALE_TAGS[locale], { style: 'percent', maximumFractionDigits: 0 }),
    [locale],
  );

  const box = useRef<HTMLElement | null>(null);
  const setBox = useCallback((element: HTMLElement | null) => {
    box.current = element;
  }, []);
  const draggable = placement !== 'inline';
  const contained = placement === 'contained';

  // Keyboard users must never lose their place: after a toggle, focus lands on the control that
  // replaced the one they used (collapse ⇄ expand). Pointer toggles also keep focus predictable.
  const expandRef = useRef<HTMLButtonElement>(null);
  const collapseRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef(false);
  /** The answer the player clicked is gone: focus stays in the overlay, on its confirmation (Esc works). */
  const focusOnMount = useCallback(
    (element: HTMLElement | null) => element?.focus({ preventScroll: true }),
    [],
  );
  /** When the header logo last opened the dashboard (event time): a double-click opens one, not two. */
  const openedAt = useRef(Number.NEGATIVE_INFINITY);
  useEffect(() => {
    if (!pendingFocus.current) return;
    pendingFocus.current = false;
    (collapsed ? expandRef : collapseRef).current?.focus();
  }, [collapsed]);

  const setCollapsed = useCallback(
    (next: boolean) => {
      pendingFocus.current = true;
      setCollapsedState(next);
      onCollapsedChange?.(next);
    },
    [onCollapsedChange],
  );
  const {
    position,
    size,
    dragging,
    shrinking,
    dragHandlers,
    resizeHandlers,
    onNudgeKey,
    consumeDragClick,
    reset,
  } = useOverlayPosition({
    enabled: draggable,
    position: positionProp,
    onChange: onPositionChange,
    size: sizeProp,
    onSizeChange,
    onCollapse: () => setCollapsed(true),
    box,
    collapsed,
    contained,
  });

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setCollapsed(true);
    }
  };

  const inGame = model.status !== 'idle';
  const placed = draggable
    ? cx(
        contained ? 'absolute' : 'fixed z-[2147483000]',
        !position && 'right-4 bottom-4',
        dragging && 'cursor-grabbing',
      )
    : 'relative';
  // Inline style only once the player moved it (`fixed`, extension): server-rendered markup (landing,
  // strict CSP) never carries a style attribute.
  const style = position ? { left: position.x, top: position.y } : undefined;
  const panelStyle = size ? { ...style, width: size.width, height: size.height } : style;
  const moveHint = draggable && (
    <p id={hintId} hidden>
      {labels.moveHint}
    </p>
  );

  if (collapsed) {
    return (
      <div ref={setBox} className={cx(placed, 'font-sans')} style={style}>
        <button
          ref={expandRef}
          type="button"
          data-drag-handle
          onClick={() => {
            if (!consumeDragClick()) setCollapsed(false);
          }}
          onKeyDown={onNudgeKey}
          {...(draggable ? dragHandlers : {})}
          aria-label={labels.expand}
          aria-expanded={false}
          aria-controls={panelId}
          aria-describedby={draggable ? hintId : undefined}
          className={cx(
            'group relative grid size-12 place-items-center rounded-full border border-ink-50/10 bg-ink-900/90 text-lens-400 shadow-float backdrop-blur-md transition duration-300 ease-lens hover:scale-105 hover:shadow-glow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lens-400 active:scale-95',
            draggable ? 'touch-none select-none' : '',
            dragging ? 'cursor-grabbing' : 'cursor-grab',
          )}
        >
          <LensIcon className="size-6 transition-transform duration-500 ease-lens group-hover:rotate-45" />
          {inGame && (
            <span
              className={cx(
                'absolute top-1 right-1 size-2.5 rounded-full ring-2 ring-ink-900',
                // Spectating: a quiet dot, nothing is being recorded.
                model.spectator ? 'bg-ink-300' : 'animate-pulse-dot bg-lens-400',
              )}
            />
          )}
        </button>
        {moveHint}
      </div>
    );
  }

  return (
    <section
      ref={setBox}
      id={panelId}
      aria-label={labels.region}
      onKeyDown={onKeyDown}
      style={panelStyle}
      className={cx(
        placed,
        '@container animate-lens-in overflow-hidden rounded-lens border border-ink-50/8 bg-ink-900/92 font-sans text-ink-100 shadow-float backdrop-blur-xl transition-[opacity,box-shadow] duration-200 ease-lens',
        inGame ? 'w-[36rem]' : 'w-80',
        // Fixed: never wider than the viewport, and grows with its content up to 16 px from the top
        // and bottom edges (8 px once resized: the size the player drew); only the body below the
        // header scrolls past that. Contained: the same within its parent box (default width 20 px
        // short of each side, so the landing frame keeps one column). Inline: never wider than its
        // box, and always its natural height (no nested scrollbar on the page).
        contained
          ? cx(
              'flex flex-col',
              size?.width ? 'max-w-[calc(100%-1rem)]' : 'max-w-[calc(100%-2.5rem)]',
              size?.height ? 'max-h-[calc(100%-1rem)]' : 'max-h-[calc(100%-2rem)]',
            )
          : draggable
            ? cx(
                'flex max-w-[calc(100vw-1rem)] flex-col',
                size?.height ? 'max-h-[calc(100vh-1rem)]' : 'max-h-[calc(100vh-2rem)]',
              )
            : 'max-w-full',
        shrinking && 'opacity-80 ring-2 ring-lens-400/70',
      )}
    >
      {draggable &&
        (Object.keys(HANDLES) as Array<keyof typeof HANDLES>).map((edges) => (
          // Pointer-only grips (mouse, pen, touch), hidden from assistive tech: Reset restores the default size.
          <div
            key={edges}
            aria-hidden="true"
            data-resize={edges}
            {...resizeHandlers(edges)}
            className={cx(
              'absolute z-10 touch-none rounded-full transition-colors duration-200 hover:bg-lens-400/25',
              HANDLES[edges],
            )}
          />
        ))}
      {shrinking && (
        <p
          role="status"
          className="absolute inset-0 z-20 grid place-content-center justify-items-center gap-1.5 bg-ink-950/75 p-3 text-center text-xs font-semibold text-lens-300 animate-lens-in"
        >
          <LensIcon className="size-6" />
          {labels.releaseToCollapse}
        </p>
      )}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the header is a pointer drag surface; keyboard users move it with the focusable lens handle (arrow keys). */}
      <header
        {...(draggable ? dragHandlers : {})}
        onDoubleClick={(event) => {
          if (draggable && !(event.target as Element).closest('button,select,label')) reset();
        }}
        className={cx(
          'flex shrink-0 items-center gap-2 px-3 pt-3 pb-2.5',
          draggable && 'touch-none select-none',
          draggable && (dragging ? 'cursor-grabbing' : 'cursor-grab'),
        )}
      >
        {draggable ? (
          // With a dashboard: a click (not a drag) opens it; still the move handle (drag, arrow keys).
          <button
            type="button"
            data-drag-handle
            onKeyDown={onNudgeKey}
            onClick={(event) => {
              if (consumeDragClick()) return;
              // A double-click opens one dashboard, not two. The browser's click count alone is not
              // enough: a quick "pill, then logo" counts as a double-click (the logo opens under the
              // pointer) though the logo was clicked once, so only a repeat of our own opening is skipped.
              if (event.detail >= 2 && event.timeStamp - openedAt.current < REPEAT_CLICK_MS) return;
              openedAt.current = event.timeStamp;
              onOpenDashboard?.();
            }}
            aria-label={onOpenDashboard ? labels.openDashboard : labels.move}
            aria-describedby={hintId}
            title={onOpenDashboard ? labels.openDashboard : labels.moveHint}
            className={cx(
              iconButton,
              'text-lens-400',
              onOpenDashboard && 'hover:text-lens-300',
              dragging ? 'cursor-grabbing' : onOpenDashboard ? 'cursor-pointer' : 'cursor-grab',
            )}
          >
            <LensIcon className="size-5" />
          </button>
        ) : (
          <LensIcon className="ml-1 size-5 shrink-0 text-lens-400" />
        )}
        <div className="min-w-0 flex-1">
          {inGame && model.gameNumber !== undefined ? (
            // One line that ends in an ellipsis when the panel is narrow (never clipped or wrapped).
            <p className="truncate text-sm font-semibold tracking-tight">
              <span
                className={cx(
                  'mr-2 inline-block size-1.5 rounded-full align-middle',
                  model.spectator ? 'bg-ink-300' : 'animate-pulse-dot bg-lens-400',
                )}
              />
              {interpolate(labels.game, { n: model.gameNumber })}
              {model.between ? (
                <span className="font-normal text-ink-300"> · {labels.betweenGames}</span>
              ) : (
                model.onThePlay !== undefined && (
                  <span className="font-normal text-ink-300">
                    {' '}
                    · {model.onThePlay ? labels.onThePlay : labels.onTheDraw}
                  </span>
                )
              )}
            </p>
          ) : (
            <p className="truncate text-sm font-semibold tracking-tight text-ink-200">{labels.idle}</p>
          )}
        </div>
        {draggable && (position || size) && (
          <button type="button" onClick={reset} aria-label={labels.resetPosition} className={iconButton}>
            <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
              <path
                d="M3 8a5 5 0 1 0 1.5-3.6M3 3v3h3"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        )}
        <button
          ref={collapseRef}
          type="button"
          onClick={() => setCollapsed(true)}
          aria-label={labels.collapse}
          aria-expanded={true}
          aria-controls={panelId}
          className={iconButton}
        >
          <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
            <path d="M3.5 8h9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
          </svg>
        </button>
      </header>
      {moveHint}
      <ScrollBody scroll={draggable} label={labels.region}>
        {model.spectator && (
          <p
            role="status"
            className="mx-3 mb-2.5 flex w-fit items-center gap-2 rounded-full border border-ink-50/10 bg-ink-800 px-3 py-1 text-xs text-ink-200"
          >
            <EyeIcon className="size-3.5 shrink-0 text-ink-300" />
            {labels.spectatorNotice}
          </p>
        )}

        {model.spectator ? (
          inGame && (
            <div className="grid gap-2 px-3 pb-3 @min-[460px]:grid-cols-2">
              {model.spectator.players.map((player) => (
                <Column key={player.number} title={interpolate(labels.spectatorPlayer, { n: player.number })}>
                  <CardRows cards={player.cards} labels={labels} tone="flare" />
                </Column>
              ))}
            </div>
          )
        ) : !inGame ? (
          model.confirm && (model.confirm.options.length > 0 || (model.confirm.more?.length ?? 0) > 0) ? (
            <section aria-label={labels.confirmTitle} className="space-y-2 px-4 pb-4">
              <p className="text-sm font-semibold text-ink-50">{labels.confirmTitle}</p>
              <p className="text-xs text-ink-300">{labels.confirmHint}</p>
              <div className="flex flex-col gap-1.5">
                {model.confirm.options.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => onConfirmArchetype?.(option.id)}
                    className={cx(
                      'flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl border border-ink-50/8 bg-ink-800 px-3 text-left text-sm text-ink-100 transition hover:border-flare-400/40',
                      ring,
                    )}
                  >
                    <span>{option.name}</span>
                    <span className="font-mono text-xs text-ink-300 tabular-nums">
                      {option.confidence === undefined ? labels.setByYou : percent.format(option.confidence)}
                    </span>
                  </button>
                ))}
                {/* The archetype is not among the estimates (or nothing was recognised): pick it. */}
                {model.confirm.more && model.confirm.more.length > 0 && (
                  <ArchetypeSelect
                    value=""
                    options={model.confirm.more}
                    label={labels.overrideLabel}
                    placeholder={labels.overrideLabel}
                    className="min-h-11 w-full rounded-xl px-2.5 text-sm text-ink-100"
                    onChange={(id) => id && onConfirmArchetype?.(id)}
                  />
                )}
                {/* Always the last choice: an off-meta or unlisted deck (ADR-0033). */}
                <button
                  type="button"
                  onClick={() => onConfirmArchetype?.(OTHER_ARCHETYPE_ID)}
                  className={cx(
                    'flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-ink-50/15 bg-ink-800 px-3 text-left text-sm text-ink-100 transition hover:border-flare-400/40',
                    ring,
                  )}
                >
                  <span>{labels.otherArchetype}</span>
                  <span className="text-xs text-ink-300">{labels.otherArchetypeHint}</span>
                </button>
                {onNameArchetype && (
                  <NameDeckForm
                    labels={labels}
                    suggested={model.confirm.suggestedName}
                    onName={onNameArchetype}
                  />
                )}
                <button
                  type="button"
                  onClick={() => onDismissConfirm?.()}
                  className={cx(
                    'min-h-11 cursor-pointer rounded-xl px-3 text-sm text-ink-300 hover:bg-ink-50/5',
                    ring,
                  )}
                >
                  {labels.confirmSkip}
                </button>
              </div>
            </section>
          ) : model.confirmed ? (
            // The answer is saved: say so, briefly, before the overlay folds back (ADR-0035).
            <p
              ref={focusOnMount}
              tabIndex={-1}
              role="status"
              className="mx-3 mb-3 flex items-center gap-2 rounded-xl border border-lens-400/30 bg-lens-400/10 px-3 py-2.5 text-sm font-medium text-ink-50 outline-none animate-lens-in"
            >
              <CheckIcon className="size-4 shrink-0 text-lens-400" />
              {interpolate(labels.confirmSaved, {
                archetype:
                  model.confirmed.id === OTHER_ARCHETYPE_ID ? labels.otherArchetype : model.confirmed.name,
              })}
            </p>
          ) : (
            <p className="px-4 pb-5 text-sm leading-relaxed text-ink-300">{labels.idleHint}</p>
          )
        ) : (
          <>
            {model.sideboard ? (
              <SideboardPanel plan={model.sideboard} labels={labels} />
            ) : model.pickArchetype ? (
              <p className="px-4 pb-2 text-xs text-ink-300">{labels.pickArchetype}</p>
            ) : null}
            <div className="grid gap-2 px-3 pb-3 @min-[460px]:grid-cols-2">
              <Column title={labels.deckColumn} aside={<LibraryCount model={model} labels={labels} />}>
                <DeckColumn model={model} labels={labels} percent={percent} />
              </Column>
              <Column
                title={labels.opponentColumn}
                aside={
                  // Only once known: an "unknown" label would be clutter during play.
                  model.format &&
                  model.format !== 'other' && (
                    <span className="rounded-full border border-ink-50/10 px-2 py-0.5 text-[0.6875rem] text-ink-200">
                      {formatName(model.format)}
                    </span>
                  )
                }
              >
                <OpponentColumn
                  model={model}
                  labels={labels}
                  percent={percent}
                  onOverride={onOverrideArchetype}
                  onName={onNameOverride}
                />
              </Column>
            </div>
          </>
        )}
      </ScrollBody>
    </section>
  );
};

interface PanelProps {
  readonly model: OverlayViewModel;
  readonly labels: OverlayLabels;
  readonly percent: Intl.NumberFormat;
}

/**
 * The panel body under the header. With `scroll` (in-game, fixed) it is the panel's only scroll
 * region: it grows with its content (a 60-card deck shows no scrollbar) and scrolls only past the
 * panel's height cap, with a 4 px stealth scrollbar and a bottom fade while content remains below.
 * CSS only, no observers or listeners in the game page (the fade is a scroll-driven animation).
 * Always one named tab stop: browsers make a scroller focusable only when it holds no controls, and
 * the deck rows below the fold have none, so keyboard users could not otherwise reach them (WCAG
 * 2.1.1, axe scrollable-region-focusable).
 */
const ScrollBody = ({ scroll, label, children }: { scroll: boolean; label: string; children: ReactNode }) =>
  scroll ? (
    // biome-ignore lint/a11y/useSemanticElements: a <fieldset> would announce a form; this is a scroll region.
    <div
      data-scroll-body
      role="group"
      aria-label={label}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: WCAG 2.1.1: a scrollable region must be keyboard-scrollable (axe scrollable-region-focusable).
      tabIndex={0}
      className="scrollbar-stealth scroll-fade min-h-0 overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lens-400"
    >
      {children}
    </div>
  ) : (
    <div>{children}</div>
  );

/** One column of the panel: natural height, the panel body scrolls (never a nested scrollbar). */
const Column = ({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) => {
  const id = useId();
  return (
    <section aria-labelledby={id} className="min-w-0 rounded-xl bg-ink-850/80 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id={id} className="text-[0.6875rem] font-semibold tracking-[0.12em] text-ink-300 uppercase">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
};

/**
 * Native <progress> instead of inline `style={{ width }}`: SSR output stays compatible with a strict
 * CSP (no style attributes) and the value is exposed to assistive tech for free. The width animation
 * is switched off under `prefers-reduced-motion` (the global rule in tokens.css does not reach
 * `::-webkit-progress-value`).
 */
const Bar = ({ value, tone, className }: { value: number; tone: 'flare' | 'lens'; className: string }) => (
  <progress
    aria-hidden="true"
    value={value}
    max={1}
    className={cx(
      'block w-full appearance-none overflow-hidden rounded-lg border-0 bg-transparent',
      '[&::-webkit-progress-value]:rounded-lg [&::-webkit-progress-value]:transition-[width] [&::-webkit-progress-value]:duration-700 [&::-webkit-progress-value]:ease-lens motion-reduce:[&::-webkit-progress-value]:transition-none',
      tone === 'flare'
        ? 'rounded-full bg-ink-700 [&::-moz-progress-bar]:bg-flare-400 [&::-webkit-progress-bar]:bg-ink-700 [&::-webkit-progress-value]:bg-flare-400'
        : '[&::-moz-progress-bar]:bg-lens-400/10 [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-lens-400/10',
      className,
    )}
  />
);

const SectionTitle = ({ children }: { children: string }) => (
  <h3 className="mb-1.5 text-[0.6875rem] font-medium tracking-wide text-ink-300 uppercase">{children}</h3>
);

const DRAWS_UNAVAILABLE = {
  'no-deck': 'oddsNoDeck',
  'not-game-one': 'oddsNotGameOne',
  'attached-late': 'oddsAttachedLate',
  'deck-mismatch': 'oddsDeckMismatch',
  waiting: 'oddsWaiting',
} as const satisfies Record<DrawsUnavailableReason, keyof OverlayLabels>;

/** One card per row: 26px, never wrapping, in a stable order (rows never jump during play). */
const rowClass =
  'relative grid h-6.5 items-center gap-2 overflow-hidden rounded-md px-1.5 text-[0.8125rem] leading-none';

const BADGE = {
  exact: ['badgeExact', 'badgeExactHint'],
  synced: ['badgeSynced', 'badgeSyncedHint'],
} as const satisfies Record<DeckBadge['kind'], readonly [keyof OverlayLabels, keyof OverlayLabels]>;

const Badge = ({ badge, labels }: { badge: DeckBadge; labels: OverlayLabels }) => {
  const [text, hint] = BADGE[badge.kind];
  return (
    <span
      title={labels[hint]}
      className="shrink-0 rounded-full border border-lens-400/30 px-1.5 py-0.5 font-mono text-[0.625rem] text-lens-300 tabular-nums"
    >
      {labels[text]}
      <span className="sr-only">: {labels[hint]}</span>
    </span>
  );
};

const DeckColumn = ({ model, labels, percent }: PanelProps) => {
  const deck = model.deck;
  if (!deck)
    return (
      <>
        {model.ownCards && model.ownCards.length > 0 && (
          <>
            <SectionTitle>{labels.ownCardsTitle}</SectionTitle>
            <CardRows cards={model.ownCards} labels={labels} tone="lens" />
          </>
        )}
        <p role="status" className="mt-2 text-xs leading-relaxed text-ink-300">
          {labels.oddsNoDeck}
        </p>
      </>
    );
  const best = Math.max(0, ...deck.rows.map((r) => r.nextDraw ?? 0));
  // Approximate odds (the library's order is partly known) carry a "~", never disappear; the
  // status line says so, also to assistive tech.
  const reason = model.drawsUnavailable;
  const notice = reason
    ? reason !== 'no-deck' && labels[DRAWS_UNAVAILABLE[reason]]
    : model.orderPartlyKnown && labels.oddsApproximate;
  return (
    <>
      <div className="mb-2 flex min-w-0 items-center gap-2">
        <p className="min-w-0 flex-1 truncate font-display text-base font-semibold tracking-tight text-lens-300">
          {deck.name ?? labels.unnamedDeck}
        </p>
        {deck.badge && <Badge badge={deck.badge} labels={labels} />}
      </div>
      {notice && (
        <p role="status" className="mb-1.5 text-xs text-ink-300">
          {notice}
        </p>
      )}
      {deck.landOdds !== undefined && (
        <p className="mb-1.5 font-mono text-xs text-lens-300 tabular-nums">
          {interpolate(labels.landOdds, {
            p: (model.orderPartlyKnown ? '~' : '') + percent.format(deck.landOdds),
          })}
        </p>
      )}
      <ul className="space-y-px">
        {deck.rows.map((row) => {
          const gone = row.left === 0;
          const odds = row.nextDraw !== undefined && !gone;
          return (
            <li
              key={row.card}
              className={cx(rowClass, 'grid-cols-[2.25rem_minmax(0,1fr)_2.5rem]', gone && 'text-ink-400')}
            >
              {odds && best > 0 && (
                <Bar
                  value={Math.max(0.04, (row.nextDraw ?? 0) / best)}
                  tone="lens"
                  className="absolute inset-0 h-full"
                />
              )}
              <span
                aria-hidden="true"
                className={cx(
                  'relative font-mono text-[0.6875rem] tabular-nums',
                  gone ? 'text-ink-400' : 'text-lens-300',
                )}
              >
                {row.left}/{row.total}
              </span>
              <span className={cx('relative truncate', !gone && 'text-ink-100')}>
                {row.card}
                <span className="sr-only">
                  {`, ${interpolate(labels.rowLeft, { left: row.left, total: row.total })}`}
                  {odds &&
                    `, ${interpolate(labels.rowNextDraw, { chance: percent.format(row.nextDraw ?? 0) })}`}
                </span>
              </span>
              <span
                aria-hidden="true"
                className="relative text-right font-mono text-xs text-lens-300 tabular-nums"
              >
                {odds ? (model.orderPartlyKnown ? '~' : '') + percent.format(row.nextDraw ?? 0) : ''}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
};

/** Library counter for the deck column header: cards left of the deck size. */
const LibraryCount = ({ model, labels }: { model: OverlayViewModel; labels: OverlayLabels }) =>
  model.deck?.librarySize === undefined ? null : (
    <span className="font-mono text-[0.6875rem] text-ink-200 tabular-nums">
      <span aria-hidden="true">
        {model.deck.librarySize}/{model.deck.total}
      </span>
      <span className="sr-only">
        {interpolate(labels.libraryCount, { left: model.deck.librarySize, total: model.deck.total })}
      </span>
    </span>
  );

const PlanRows = ({
  title,
  cards,
  sign,
}: {
  title: string;
  cards: ReadonlyArray<{ name: string; count: number }>;
  sign: '+' | '−';
}) =>
  cards.length === 0 ? null : (
    <div className="min-w-0">
      <p className="mb-0.5 text-[0.6875rem] font-medium tracking-wide text-ink-300 uppercase">{title}</p>
      <ul className="space-y-px">
        {cards.map((card) => (
          <li key={card.name} className={cx(rowClass, 'grid-cols-[2rem_minmax(0,1fr)] px-0')}>
            <span
              className={cx(
                'font-mono text-xs tabular-nums',
                sign === '+' ? 'text-lens-300' : 'text-flare-300',
              )}
            >
              {sign}
              {card.count}
            </span>
            <span className="truncate text-ink-100">{card.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );

/** OUT then IN, side by side: what to take out of the main deck, what to bring in. */
const Plan = ({
  plan,
  labels,
}: {
  plan: {
    in: ReadonlyArray<{ name: string; count: number }>;
    out: ReadonlyArray<{ name: string; count: number }>;
  };
  labels: OverlayLabels;
}) => (
  <div className="grid grid-cols-2 gap-3">
    <PlanRows title={labels.sideOut} cards={plan.out} sign="−" />
    <PlanRows title={labels.sideIn} cards={plan.in} sign="+" />
  </div>
);

/**
 * Between games (and in game 2+): the player's plan for the matchup, open by default, folds away
 * with one click. This match's swaps first (what the deck is now), then their guide, then their last
 * swaps in past matches. Without a guide or past swaps it says so: swaps made now are saved anyway.
 */
const SideboardPanel = ({
  plan,
  labels,
}: {
  plan: NonNullable<OverlayViewModel['sideboard']>;
  labels: OverlayLabels;
}) => {
  const [open, setOpen] = useState(true);
  const id = useId();
  const title = interpolate(labels.sideboardPlan, { archetype: plan.archetype });
  const swaps = plan.thisMatch;
  const blocks: Array<{ key: string; node: ReactNode }> = [];
  if (swaps)
    blocks.push({
      key: 'match',
      node: (
        <>
          <p className="mb-1 text-xs font-semibold text-lens-300">
            {interpolate(labels.thisMatchSwaps, { n: swaps.game })}
          </p>
          {swaps.in.length + swaps.out.length > 0 ? (
            <Plan plan={swaps} labels={labels} />
          ) : (
            <p className="text-xs text-ink-300">{labels.noSwaps}</p>
          )}
        </>
      ),
    });
  if (plan.empty)
    blocks.push({
      key: 'empty',
      node: (
        <p className="text-xs leading-relaxed text-ink-200">
          {interpolate(labels.noPlanYet, { archetype: plan.archetype })}
          {!swaps && <span className="mt-1 block text-ink-300">{labels.swapsHint}</span>}
        </p>
      ),
    });
  if (plan.guide) {
    const guide = plan.guide;
    blocks.push({
      key: 'guide',
      node: (
        <>
          <p className="mb-1 text-xs font-semibold text-lens-300">{labels.guideTitle}</p>
          <Plan plan={guide} labels={labels} />
          {guide.notes && (
            <div className="mt-2">
              <p className="text-xs font-semibold text-ink-100">{labels.guideNotes}</p>
              <p className="text-xs leading-relaxed text-ink-200">{guide.notes}</p>
            </div>
          )}
        </>
      ),
    });
  }
  if (plan.learned) {
    const learned = plan.learned;
    blocks.push({
      key: 'learned',
      node: (
        <>
          <p className="mb-1 flex flex-wrap items-baseline justify-between gap-x-2 text-xs text-ink-300">
            <span className="font-semibold text-lens-300">
              {interpolate(labels.learnedTitle, { archetype: plan.archetype })}
            </span>
            <span>{interpolate(labels.learnedFrom, { n: learned.matches })}</span>
          </p>
          <Plan plan={learned} labels={labels} />
        </>
      ),
    });
  }
  return (
    <div className="mx-3 mb-2 rounded-xl border border-lens-400/20 bg-lens-400/6">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className={cx(
            'flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-left text-xs font-semibold text-lens-300 pointer-coarse:min-h-11',
            ring,
          )}
        >
          {title}
          <svg
            viewBox="0 0 16 16"
            className={cx('size-3.5 shrink-0 transition-transform duration-200', open && 'rotate-180')}
            aria-hidden="true"
          >
            <path
              d="m4 6 4 4 4-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </h2>
      {open && (
        <section id={id} aria-label={title} className="space-y-2 px-3 pb-3">
          {blocks.map(({ key, node }, i) => (
            <div key={key} className={cx(i > 0 && 'border-t border-ink-50/8 pt-2')}>
              {node}
            </div>
          ))}
        </section>
      )}
    </div>
  );
};

/** A labelled archetype picker: the first entry (value '') is `placeholder`. */
const ArchetypeSelect = ({
  value,
  options,
  label,
  placeholder,
  className,
  onChange,
  selectRef,
}: {
  value: string;
  options: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  label: string;
  placeholder: string;
  className: string;
  onChange: (id: string) => void;
  selectRef?: RefObject<HTMLSelectElement | null>;
}) => {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        ref={selectRef}
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cx('min-w-0 cursor-pointer truncate border border-ink-50/10 bg-ink-800', className, ring)}
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </>
  );
};

const focusField = (element: HTMLElement | null) => element?.focus({ preventScroll: true });

/** Names an unlisted deck after a match (ADR-0045): kept on the device, offered again in that format. */
const NameDeckForm = ({
  labels,
  suggested,
  onName,
  label = labels.nameDeck,
  field = 'min-h-11 rounded-xl border border-ink-50/10 bg-ink-800 px-3 text-sm',
  onCancel,
}: {
  labels: OverlayLabels;
  suggested: string | undefined;
  onName: (name: string) => void;
  label?: string;
  field?: string;
  /** In game: the field takes the focus, and Escape gives the picker back. */
  onCancel?: () => void;
}) => {
  const id = useId();
  return (
    <form
      className="flex gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        const name = new FormData(event.currentTarget).get('name');
        if (typeof name === 'string' && name.trim()) onName(name);
      }}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        name="name"
        defaultValue={suggested}
        maxLength={MAX_CUSTOM_ARCHETYPE_NAME}
        placeholder={label}
        ref={onCancel && focusField}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && onCancel) {
            event.stopPropagation();
            onCancel();
          }
        }}
        autoComplete="off"
        className={cx(field, 'min-w-0 flex-1 text-ink-100 placeholder:text-ink-300', ring)}
      />
      <button
        type="submit"
        className={cx(field, 'cursor-pointer text-ink-100 hover:border-flare-400/40', ring)}
      >
        {labels.nameDeckSave}
      </button>
    </form>
  );
};

const OpponentColumn = ({
  model,
  labels,
  percent,
  onOverride,
  onName,
}: PanelProps & {
  onOverride: ((id: string | null) => void) | undefined;
  onName: ((name: string) => void) | undefined;
}) => {
  const [top, ...rest] = model.archetypes;
  const override = model.archetypeOverride;
  // "Other…" (ADR-0055) is always the last choice; '+' is never an archetype id.
  const [naming, setNaming] = useState(false);
  const picker = useRef<HTMLSelectElement>(null);
  // The field goes (saved or Esc): the focus lands back on the picker.
  const stopNaming = () => {
    setNaming(false);
    picker.current?.focus();
  };
  const options = [
    ...(model.archetypeOptions ?? []),
    ...(onName ? [{ id: '+', name: `${labels.otherArchetype}…` }] : []),
  ];
  const likely = override?.name ?? top?.name;
  return (
    <>
      {(override || top) && (
        <div className="rounded-lg border border-flare-400/20 bg-flare-400/6 px-2.5 py-2">
          <p className="sr-only">{labels.likelyArchetype}</p>
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate font-display text-base font-semibold tracking-tight text-flare-300">
              {likely}
            </span>
            <span className="shrink-0 font-mono text-xs text-flare-300 tabular-nums">
              {override ? labels.setByYou : top && percent.format(top.confidence)}
            </span>
          </div>
          {!override && top && <Bar value={top.confidence} tone="flare" className="mt-1.5 h-1" />}
          {(override ? model.archetypes : rest).length > 0 && (
            <p className="mt-1 truncate text-[0.6875rem] text-ink-300">
              {(override
                ? (list: string) => interpolate(labels.estimates, { list })
                : (list: string) => list)(
                (override ? model.archetypes : rest)
                  .map((a) => `${a.name} ${percent.format(a.confidence)}`)
                  .join(' · '),
              )}
            </p>
          )}
        </div>
      )}
      {onOverride && options.length > 0 && (
        <div className="mt-1.5 flex items-center gap-2">
          <ArchetypeSelect
            selectRef={picker}
            value={naming ? '+' : (override?.id ?? '')}
            options={options}
            label={labels.overrideLabel}
            placeholder={labels.overrideAuto}
            className="h-7 flex-1 rounded-md px-1.5 text-xs text-ink-50 pointer-coarse:min-h-11"
            onChange={(id) => {
              setNaming(id === '+');
              if (id !== '+') onOverride(id || null);
            }}
          />
        </div>
      )}
      {naming && onName && (
        <div className="mt-1.5">
          <NameDeckForm
            labels={labels}
            suggested={undefined}
            label={labels.deckName}
            field="h-7 rounded-md border border-ink-50/10 bg-ink-800 px-1.5 text-xs pointer-coarse:min-h-11"
            onName={(name) => {
              stopNaming();
              onName(name);
            }}
            onCancel={stopNaming}
          />
        </div>
      )}
      {model.headToHead && (
        <p className="mt-2 text-xs text-ink-200">
          {interpolate(model.headToHead.lastArchetype ? labels.metBeforeLast : labels.metBefore, {
            record: model.headToHead.record,
            archetype: model.headToHead.lastArchetype ?? '',
          })}
        </p>
      )}
      <div className="mt-2.5">
        <SectionTitle>{labels.cardsSeen}</SectionTitle>
        <CardRows cards={model.opponentCards} labels={labels} tone="flare" archetype={likely} />
      </div>
    </>
  );
};

/**
 * Cards seen, one per row: copies, name, and a mark on the likely archetype's signature cards (its
 * meaning in its tooltip and its accessible name). A card only revealed so far (not played) is set in
 * muted italics; a card of earlier games only (not seen this game) is muted and tagged with those
 * games. Both are said in words to assistive tech.
 */
const CardRows = ({
  cards,
  labels,
  tone,
  archetype,
}: {
  cards: ReadonlyArray<{
    name: string;
    count: number;
    signature?: boolean;
    revealed?: boolean;
    earlier?: readonly number[];
  }>;
  labels: OverlayLabels;
  tone: 'flare' | 'lens';
  archetype?: string | undefined;
}) =>
  cards.length === 0 ? (
    <p className="text-sm text-ink-300">{labels.noCardsYet}</p>
  ) : (
    <ul className="space-y-px">
      {cards.map((card) => {
        const muted = card.revealed || (card.earlier && card.earlier.length > 0);
        return (
          <li key={card.name} className={cx(rowClass, 'grid-cols-[1.75rem_minmax(0,1fr)_1rem]')}>
            <span
              className={cx(
                'font-mono text-[0.6875rem] tabular-nums',
                tone === 'flare' ? 'text-flare-300' : 'text-lens-300',
              )}
            >
              {card.count}×
            </span>
            <span className="flex min-w-0 items-baseline gap-1.5">
              <span
                className={cx('truncate', muted ? 'text-ink-300' : 'text-ink-100', card.revealed && 'italic')}
              >
                {card.name}
                {card.revealed && <span className="sr-only">, {labels.revealedCard}</span>}
                {card.earlier && card.earlier.length > 0 && (
                  <span className="sr-only">
                    , {interpolate(labels.seenEarlier, { list: card.earlier.join(', ') })}
                  </span>
                )}
              </span>
              {card.earlier && card.earlier.length > 0 && (
                <span
                  aria-hidden="true"
                  className="shrink-0 rounded border border-ink-50/15 px-1 font-mono text-[0.625rem] leading-4 text-ink-300"
                >
                  {card.earlier.map((n) => interpolate(labels.earlierTag, { n })).join('·')}
                </span>
              )}
            </span>
            {card.signature && archetype ? (
              <SignatureMark label={interpolate(labels.signatureCard, { archetype })} />
            ) : (
              <span />
            )}
          </li>
        );
      })}
    </ul>
  );

/**
 * The ◆ on a signature card. Its meaning is its name (assistive tech), its native tooltip on hover
 * (drawn by the browser, so never clipped by the row). No caption under the list: zero clutter in game.
 */
const SignatureMark = ({ label }: { label: string }) => (
  <span
    role="img"
    aria-label={label}
    title={label}
    className="flex size-4 cursor-help items-center justify-center"
  >
    <svg viewBox="0 0 12 12" className="size-2.5 text-flare-400" aria-hidden="true">
      <path d="M6 1 11 6 6 11 1 6Z" fill="currentColor" />
    </svg>
  </span>
);

/** Saved answer marker (decorative: the text next to it says it in words). */
const CheckIcon = ({ className }: { className: string }) => (
  <svg viewBox="0 0 16 16" className={className} aria-hidden="true">
    <path
      d="M3.5 8.5 6.5 11.5 12.5 4.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Spectator mode marker (decorative: the notice next to it says it in words). */
const EyeIcon = ({ className }: { className: string }) => (
  <svg viewBox="0 0 16 16" className={className} aria-hidden="true">
    <path
      d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <circle cx="8" cy="8" r="2" fill="currentColor" />
  </svg>
);
