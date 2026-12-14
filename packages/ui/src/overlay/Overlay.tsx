import { formatDisplayName } from '@taplens/shared/formats';
import { interpolate, LOCALE_TAGS, type Locale } from '@taplens/shared/i18n';
import {
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { LensIcon } from '../icons/LensIcon';
import { type OverlayLabels, overlayLabels } from './i18n';
import type { Point } from './position';
import type { DrawsUnavailableReason, OverlayViewModel } from './types';
import { useOverlayPosition } from './use-overlay-position';

export interface OverlayProps {
  readonly model: OverlayViewModel;
  readonly locale?: Locale;
  readonly labels?: OverlayLabels;
  /** Controlled collapsed state. Omit to let the component manage it. */
  readonly collapsed?: boolean;
  readonly defaultCollapsed?: boolean;
  readonly onCollapsedChange?: (collapsed: boolean) => void;
  /** `fixed` floats over the page and can be dragged (extension); `inline` flows in the page (landing demo). */
  readonly placement?: 'fixed' | 'inline';
  /** Controlled top-left position (`fixed` only); `null` = default bottom-right anchor. */
  readonly position?: Point | null;
  /** The player moved the overlay (drag, arrow keys, collapse ⇄ expand) or reset it (`null`). */
  readonly onPositionChange?: (position: Point | null) => void;
  /** The player picked the opponent archetype in the post-match question. */
  readonly onConfirmArchetype?: (archetypeId: string) => void;
  /** The player skipped the post-match question. */
  readonly onDismissConfirm?: () => void;
  /** The player corrected the archetype during the match (`null` = back to the estimate). */
  readonly onOverrideArchetype?: (archetypeId: string | null) => void;
}

const cx = (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(' ');
const ring = 'focus-visible:outline-2 focus-visible:outline-lens-400';
const iconButton = cx(
  'grid size-8 shrink-0 cursor-pointer place-items-center rounded-full pointer-coarse:size-11 text-ink-300 transition duration-200 ease-lens hover:bg-ink-50/6 hover:text-ink-50',
  ring,
);
const formatName = formatDisplayName;

/**
 * In-game overlay. Collapses to a single 48px lens button so it never covers the board: zero clutter
 * by default, full detail one click (or Esc) away. Expanded, two columns: the player's deck and odds
 * on the left (lens), the opponent on the right (flare). With `placement="fixed"` the header and the
 * pill drag it anywhere (4 px threshold, clamped 8 px inside the viewport), arrow keys nudge it.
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
  onConfirmArchetype,
  onDismissConfirm,
  onOverrideArchetype,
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
  const draggable = placement === 'fixed';
  const { position, dragging, dragHandlers, onNudgeKey, consumeDragClick, reset } = useOverlayPosition({
    enabled: draggable,
    position: positionProp,
    onChange: onPositionChange,
    box,
    collapsed,
  });

  // Keyboard users must never lose their place: after a toggle, focus lands on the control that
  // replaced the one they used (collapse ⇄ expand). Pointer toggles also keep focus predictable.
  const expandRef = useRef<HTMLButtonElement>(null);
  const collapseRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef(false);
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

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setCollapsed(true);
    }
  };

  const inGame = model.status !== 'idle';
  const placed = draggable
    ? cx('fixed z-[2147483000]', !position && 'right-4 bottom-4', dragging && 'cursor-grabbing')
    : 'relative';
  // Inline style only once the player moved it (`fixed`, extension): server-rendered markup (landing,
  // strict CSP) never carries a style attribute.
  const style = position ? { left: position.x, top: position.y } : undefined;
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
      style={style}
      className={cx(
        placed,
        '@container animate-lens-in overflow-hidden rounded-lens border border-ink-50/8 bg-ink-900/92 font-sans text-ink-100 shadow-float backdrop-blur-xl',
        inGame ? 'w-[36rem]' : 'w-80',
        // Fixed: never wider than the viewport. Inline (landing demo): never wider than its box.
        draggable ? 'max-w-[calc(100vw-1rem)]' : 'max-w-full',
      )}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the header is a pointer drag surface; keyboard users move it with the focusable lens handle (arrow keys). */}
      <header
        {...(draggable ? dragHandlers : {})}
        onDoubleClick={(event) => {
          if (draggable && !(event.target as Element).closest('button:not([data-drag-handle]),select,label'))
            reset();
        }}
        className={cx(
          'flex items-center gap-2 px-3 pt-3 pb-2.5',
          draggable && 'touch-none select-none',
          draggable && (dragging ? 'cursor-grabbing' : 'cursor-grab'),
        )}
      >
        {draggable ? (
          <button
            type="button"
            data-drag-handle
            onKeyDown={onNudgeKey}
            aria-label={labels.move}
            aria-describedby={hintId}
            title={labels.moveHint}
            className={cx(iconButton, 'text-lens-400', dragging ? 'cursor-grabbing' : 'cursor-grab')}
          >
            <LensIcon className="size-5" />
          </button>
        ) : (
          <LensIcon className="ml-1 size-5 shrink-0 text-lens-400" />
        )}
        <div className="min-w-0 flex-1">
          {inGame && model.gameNumber !== undefined ? (
            <p className="flex items-center gap-2 text-sm font-semibold tracking-tight">
              <span
                className={cx(
                  'size-1.5 rounded-full',
                  model.spectator ? 'bg-ink-300' : 'animate-pulse-dot bg-lens-400',
                )}
              />
              {interpolate(labels.game, { n: model.gameNumber })}
              {model.between ? (
                <span className="font-normal text-ink-300">· {labels.betweenGames}</span>
              ) : (
                model.onThePlay !== undefined && (
                  <span className="font-normal text-ink-300">
                    · {model.onThePlay ? labels.onThePlay : labels.onTheDraw}
                  </span>
                )
              )}
            </p>
          ) : (
            <p className="text-sm font-semibold tracking-tight text-ink-200">{labels.idle}</p>
          )}
        </div>
        {draggable && position && (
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
          <div className="grid gap-2 px-3 pb-3 @lg:grid-cols-2">
            {model.spectator.players.map((player) => (
              <Column key={player.number} title={interpolate(labels.spectatorPlayer, { n: player.number })}>
                <CardChips cards={player.cards} labels={labels} />
              </Column>
            ))}
          </div>
        )
      ) : !inGame ? (
        model.confirm && model.confirm.options.length > 0 ? (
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
        ) : (
          <p className="px-4 pb-5 text-sm leading-relaxed text-ink-300">{labels.idleHint}</p>
        )
      ) : (
        <div className="grid gap-2 px-3 pb-3 @lg:grid-cols-2">
          <Column title={labels.deckColumn}>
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
            />
          </Column>
        </div>
      )}
    </section>
  );
};

interface PanelProps {
  readonly model: OverlayViewModel;
  readonly labels: OverlayLabels;
  readonly percent: Intl.NumberFormat;
}

/** One scrollable column; focusable so keyboard users can scroll it (axe scrollable-region-focusable). */
const Column = ({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) => {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: WCAG 2.1.1: a scrollable region must be keyboard-scrollable (axe scrollable-region-focusable).
      tabIndex={0}
      className="max-h-[min(22vh,11rem)] min-w-0 overflow-y-auto rounded-xl bg-ink-850/80 p-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lens-400 @lg:max-h-[min(58vh,26rem)]"
    >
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
  'order-known': 'oddsOrderKnown',
  waiting: 'oddsWaiting',
} as const satisfies Record<DrawsUnavailableReason, keyof OverlayLabels>;

const DeckColumn = ({ model, labels, percent }: PanelProps) => (
  <>
    <p
      className={cx(
        'truncate',
        model.deckName
          ? 'font-display text-base font-semibold tracking-tight text-lens-300'
          : 'text-sm text-ink-300',
      )}
    >
      {model.deckName ?? labels.noActiveDeck}
    </p>
    {model.librarySize !== undefined && (
      <p className="mt-0.5 text-[0.6875rem] text-ink-300 tabular-nums">
        {interpolate(labels.library, { n: model.librarySize })}
        {model.cardsDrawn !== undefined && ` · ${interpolate(labels.drawn, { n: model.cardsDrawn })}`}
      </p>
    )}
    <div className="mt-3">
      <SectionTitle>{labels.nextDraw}</SectionTitle>
      {model.draws.length === 0 && model.drawsUnavailable && (
        <p role="status" className="text-sm text-ink-300">
          {labels[DRAWS_UNAVAILABLE[model.drawsUnavailable]]}
        </p>
      )}
      <ul className="space-y-0.5">
        {model.draws.map((draw) => (
          <li key={draw.card} className="relative overflow-hidden rounded-lg px-2 py-1">
            <Bar value={Math.max(0.04, draw.nextDraw)} tone="lens" className="absolute inset-0 h-full" />
            <span className="relative flex items-center justify-between gap-2 text-sm">
              <span className="truncate text-ink-100">{draw.card}</span>
              <span className="flex shrink-0 items-baseline gap-2">
                <span className="text-[0.6875rem] text-ink-300">
                  {interpolate(labels.copiesLeft, { n: draw.copiesLeft })}
                </span>
                <span className="w-9 text-right font-mono text-lens-300 tabular-nums">
                  {percent.format(draw.nextDraw)}
                </span>
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  </>
);

const PlanList = ({
  title,
  cards,
  sign,
}: {
  title: string;
  cards: ReadonlyArray<{ name: string; count: number }>;
  sign: string;
}) => (
  <div>
    <p className="text-[0.6875rem] font-medium tracking-wide text-ink-300 uppercase">{title}</p>
    <ul className="mt-1 space-y-0.5 text-xs text-ink-100">
      {cards.map((card) => (
        <li key={card.name}>
          <span className="font-mono tabular-nums text-lens-300">
            {sign}
            {card.count}
          </span>{' '}
          {card.name}
        </li>
      ))}
    </ul>
  </div>
);

/** Between games (game 2+): the player's plan, open by default, folds away with one click. */
const SideboardDrawer = ({
  plan,
  labels,
}: {
  plan: NonNullable<OverlayViewModel['sideboard']>;
  labels: OverlayLabels;
}) => {
  const [open, setOpen] = useState(true);
  const id = useId();
  const title = interpolate(labels.sideboardPlan, { archetype: plan.archetype });
  return (
    <div className="mb-3 rounded-xl border border-lens-400/20 bg-lens-400/6">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className={cx(
            'flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-left text-xs font-semibold text-lens-300',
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
      </h3>
      {open && (
        <section id={id} aria-label={title} className="px-3 pb-3">
          <div className="grid grid-cols-2 gap-3">
            <PlanList title={labels.sideIn} cards={plan.in} sign="+" />
            <PlanList title={labels.sideOut} cards={plan.out} sign="−" />
          </div>
          {plan.notes && <p className="mt-2 text-xs leading-relaxed text-ink-200">{plan.notes}</p>}
        </section>
      )}
    </div>
  );
};

const OpponentColumn = ({
  model,
  labels,
  percent,
  onOverride,
}: PanelProps & { onOverride: ((id: string | null) => void) | undefined }) => {
  const [top, ...rest] = model.archetypes;
  const override = model.archetypeOverride;
  const options = model.archetypeOptions ?? [];
  const selectId = useId();
  return (
    <>
      {model.sideboard && <SideboardDrawer plan={model.sideboard} labels={labels} />}
      {(override || top) && (
        <div>
          <SectionTitle>{labels.likelyArchetype}</SectionTitle>
          <div className="rounded-xl border border-flare-400/20 bg-flare-400/6 p-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate font-display text-lg font-semibold tracking-tight text-flare-300">
                {override ? override.name : top?.name}
              </span>
              <span className="shrink-0 font-mono text-sm text-flare-300 tabular-nums">
                {override ? labels.setByYou : top && percent.format(top.confidence)}
              </span>
            </div>
            {!override && top && <Bar value={top.confidence} tone="flare" className="mt-2 h-1" />}
            {override
              ? model.archetypes.length > 0 && (
                  <p className="mt-1.5 text-xs text-ink-300">
                    {interpolate(labels.estimates, {
                      list: model.archetypes
                        .map((a) => `${a.name} ${percent.format(a.confidence)}`)
                        .join(' · '),
                    })}
                  </p>
                )
              : rest.length > 0 && (
                  <p className="mt-2 text-xs text-ink-300">
                    {rest.map((a) => `${a.name} ${percent.format(a.confidence)}`).join(' · ')}
                  </p>
                )}
          </div>
        </div>
      )}
      {onOverride && options.length > 0 && (
        <div className="mt-2 flex items-center gap-2">
          <label htmlFor={selectId} className="shrink-0 text-xs text-ink-300">
            {labels.overrideLabel}
          </label>
          <select
            id={selectId}
            value={override?.id ?? ''}
            onChange={(event) => onOverride(event.target.value || null)}
            className={cx(
              'min-h-8 min-w-0 flex-1 cursor-pointer truncate rounded-lg border border-ink-50/10 bg-ink-800 px-2 text-xs text-ink-50 pointer-coarse:min-h-11',
              ring,
            )}
          >
            <option value="">{labels.overrideAuto}</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="mt-3">
        <SectionTitle>{labels.cardsSeen}</SectionTitle>
        <CardChips cards={model.opponentCards} labels={labels} />
      </div>
    </>
  );
};

/** Cards seen in public zones, as chips (copies counted). */
const CardChips = ({ cards, labels }: { cards: OverlayViewModel['opponentCards']; labels: OverlayLabels }) =>
  cards.length === 0 ? (
    <p className="text-sm text-ink-300">{labels.noCardsYet}</p>
  ) : (
    <ul className="flex flex-wrap gap-1.5">
      {cards.map((card) => (
        <li
          key={card.name}
          className="rounded-md border border-ink-50/6 bg-ink-800 px-2 py-1 text-xs text-ink-100"
        >
          {card.name}
          {card.count > 1 && <span className="ml-1 font-mono text-flare-300">×{card.count}</span>}
        </li>
      ))}
    </ul>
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
