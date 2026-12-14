import { interpolate, LOCALE_TAGS, type Locale } from '@taplens/shared/i18n';
import { type KeyboardEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { LensIcon } from '../icons/LensIcon';
import { type OverlayLabels, overlayLabels } from './i18n';
import type { DrawsUnavailableReason, OverlayTab, OverlayViewModel } from './types';

export interface OverlayProps {
  readonly model: OverlayViewModel;
  readonly locale?: Locale;
  readonly labels?: OverlayLabels;
  /** Controlled collapsed state. Omit to let the component manage it. */
  readonly collapsed?: boolean;
  readonly defaultCollapsed?: boolean;
  readonly onCollapsedChange?: (collapsed: boolean) => void;
  /** `fixed` pins to the viewport corner (extension); `inline` flows in the page (landing demo). */
  readonly placement?: 'fixed' | 'inline';
  readonly defaultTab?: OverlayTab;
  /** The player picked the opponent archetype in the post-match question. */
  readonly onConfirmArchetype?: (archetypeId: string) => void;
  /** The player skipped the post-match question. */
  readonly onDismissConfirm?: () => void;
}

const cx = (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(' ');

/**
 * In-game overlay. Collapses to a single 48px lens button so it never covers the board:
 * zero clutter by default, full detail one click (or Esc) away.
 */
export const Overlay = ({
  model,
  locale = 'en',
  labels = overlayLabels[locale],
  collapsed: collapsedProp,
  defaultCollapsed = false,
  onCollapsedChange,
  placement = 'fixed',
  defaultTab = 'opponent',
  onConfirmArchetype,
  onDismissConfirm,
}: OverlayProps) => {
  const [collapsedState, setCollapsedState] = useState(defaultCollapsed);
  const [tab, setTab] = useState<OverlayTab>(defaultTab);
  const collapsed = collapsedProp ?? collapsedState;
  const panelId = useId();
  const tabsId = useId();
  const percent = useMemo(
    () => new Intl.NumberFormat(LOCALE_TAGS[locale], { style: 'percent', maximumFractionDigits: 0 }),
    [locale],
  );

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

  // WAI-ARIA tabs: arrow keys move between tabs, only the selected tab is in the Tab order.
  const tabs = ['opponent', 'draws'] as const;
  const onTabKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next = tabs[(tabs.indexOf(tab) + 1) % tabs.length] as OverlayTab;
    setTab(next);
    (event.currentTarget.parentElement?.querySelector(`[data-tab="${next}"]`) as HTMLElement | null)?.focus();
  };

  const position = placement === 'fixed' ? 'fixed right-4 bottom-4 z-[2147483000]' : 'relative';
  const inGame = model.status !== 'idle';

  if (collapsed) {
    return (
      <div className={cx(position, 'font-sans')}>
        <button
          ref={expandRef}
          type="button"
          onClick={() => setCollapsed(false)}
          aria-label={labels.expand}
          aria-expanded={false}
          aria-controls={panelId}
          className="group relative grid size-12 cursor-pointer place-items-center rounded-full border border-white/10 bg-ink-900/90 text-lens-400 shadow-float backdrop-blur-md transition duration-300 ease-lens hover:scale-105 hover:shadow-glow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lens-400 active:scale-95"
        >
          <LensIcon className="size-6 transition-transform duration-500 ease-lens group-hover:rotate-45" />
          {inGame && (
            <span className="absolute top-1 right-1 size-2.5 animate-pulse-dot rounded-full bg-lens-400 ring-2 ring-ink-900" />
          )}
        </button>
      </div>
    );
  }

  return (
    <section
      id={panelId}
      aria-label={labels.region}
      onKeyDown={onKeyDown}
      className={cx(
        position,
        'w-80 animate-lens-in overflow-hidden rounded-lens border border-white/8 bg-ink-900/92 font-sans text-ink-100 shadow-float backdrop-blur-xl',
      )}
    >
      <header className="flex items-center gap-3 px-4 pt-3.5 pb-3">
        <LensIcon className="size-5 shrink-0 text-lens-400" />
        <div className="min-w-0 flex-1">
          {inGame && model.gameNumber !== undefined ? (
            <p className="flex items-center gap-2 text-sm font-semibold tracking-tight">
              <span className="size-1.5 animate-pulse-dot rounded-full bg-lens-400" />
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
        <button
          ref={collapseRef}
          type="button"
          onClick={() => setCollapsed(true)}
          aria-label={labels.collapse}
          aria-expanded={true}
          aria-controls={panelId}
          className="grid size-8 cursor-pointer pointer-coarse:size-11 place-items-center rounded-full text-ink-300 transition duration-200 ease-lens hover:bg-white/6 hover:text-ink-50 focus-visible:outline-2 focus-visible:outline-lens-400"
        >
          <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
            <path d="M3.5 8h9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      {!inGame ? (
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
                  className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl border border-white/8 bg-ink-800 px-3 text-left text-sm text-ink-100 transition hover:border-flare-400/40"
                >
                  <span>{option.name}</span>
                  <span className="font-mono text-xs text-ink-300 tabular-nums">
                    {percent.format(option.confidence)}
                  </span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => onDismissConfirm?.()}
                className="min-h-11 cursor-pointer rounded-xl px-3 text-sm text-ink-300 hover:bg-white/5"
              >
                {labels.confirmSkip}
              </button>
            </div>
          </section>
        ) : (
          <p className="px-4 pb-5 text-sm leading-relaxed text-ink-300">{labels.idleHint}</p>
        )
      ) : (
        <>
          <div
            role="tablist"
            aria-label={labels.tabsLabel}
            className="mx-4 mb-3 grid grid-cols-2 rounded-full bg-ink-800 p-1 text-xs font-medium"
          >
            {tabs.map((value) => (
              <button
                key={value}
                id={`${tabsId}-${value}`}
                data-tab={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                aria-controls={`${tabsId}-panel`}
                tabIndex={tab === value ? 0 : -1}
                onClick={() => setTab(value)}
                onKeyDown={onTabKeyDown}
                className={cx(
                  'cursor-pointer rounded-full px-3 py-1.5 pointer-coarse:min-h-11 transition duration-300 ease-lens focus-visible:outline-2 focus-visible:outline-lens-400',
                  tab === value ? 'bg-ink-600 text-ink-50 shadow-sm' : 'text-ink-300 hover:text-ink-100',
                )}
              >
                {value === 'opponent' ? labels.opponentTab : labels.drawsTab}
              </button>
            ))}
          </div>

          <div
            id={`${tabsId}-panel`}
            role="tabpanel"
            aria-labelledby={`${tabsId}-${tab}`}
            // biome-ignore lint/a11y/noNoninteractiveTabindex: focusable tabpanel per WAI-ARIA APG; WCAG 2.1.1: scrollable region must be keyboard-scrollable (axe scrollable-region-focusable).
            tabIndex={0}
            className="max-h-[min(60vh,26rem)] overflow-y-auto rounded-b-lens px-4 pb-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lens-400"
          >
            {tab === 'opponent' ? (
              <OpponentPanel model={model} labels={labels} percent={percent} />
            ) : (
              <DrawsPanel model={model} labels={labels} percent={percent} />
            )}
          </div>
        </>
      )}
    </section>
  );
};

interface PanelProps {
  readonly model: OverlayViewModel;
  readonly labels: OverlayLabels;
  readonly percent: Intl.NumberFormat;
}

/**
 * Native <progress> instead of inline `style={{ width }}`: SSR output stays compatible with a strict
 * CSP (no style attributes) and the value is exposed to assistive tech for free.
 */
const Bar = ({ value, tone, className }: { value: number; tone: 'flare' | 'lens'; className: string }) => (
  <progress
    aria-hidden="true"
    value={value}
    max={1}
    className={cx(
      'block w-full appearance-none overflow-hidden rounded-lg border-0 bg-transparent',
      '[&::-webkit-progress-value]:rounded-lg [&::-webkit-progress-value]:transition-[width] [&::-webkit-progress-value]:duration-700',
      tone === 'flare'
        ? 'rounded-full bg-ink-700 [&::-moz-progress-bar]:bg-flare-400 [&::-webkit-progress-bar]:bg-ink-700 [&::-webkit-progress-value]:bg-flare-400'
        : '[&::-moz-progress-bar]:bg-lens-400/10 [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:bg-lens-400/10',
      className,
    )}
  />
);

const SectionTitle = ({ children }: { children: string }) => (
  <h2 className="mb-2 text-[0.6875rem] font-semibold tracking-[0.12em] text-ink-400 uppercase">{children}</h2>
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

const OpponentPanel = ({ model, labels, percent }: PanelProps) => {
  const [top, ...rest] = model.archetypes;
  const plan = model.sideboard;
  return (
    <div className="space-y-4">
      {plan && (
        <section
          aria-label={interpolate(labels.sideboardPlan, { archetype: plan.archetype })}
          className="rounded-xl border border-lens-400/20 bg-lens-400/6 p-3"
        >
          <SectionTitle>{interpolate(labels.sideboardPlan, { archetype: plan.archetype })}</SectionTitle>
          <div className="grid grid-cols-2 gap-3">
            <PlanList title={labels.sideIn} cards={plan.in} sign="+" />
            <PlanList title={labels.sideOut} cards={plan.out} sign="−" />
          </div>
          {plan.notes && <p className="mt-2 text-xs leading-relaxed text-ink-200">{plan.notes}</p>}
        </section>
      )}
      {top && (
        <div>
          <SectionTitle>{labels.likelyArchetype}</SectionTitle>
          <div className="rounded-xl border border-flare-400/20 bg-flare-400/6 p-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-display text-lg font-semibold tracking-tight text-flare-300">
                {top.name}
              </span>
              <span className="font-mono text-sm text-flare-300 tabular-nums">
                {percent.format(top.confidence)}
              </span>
            </div>
            <Bar value={top.confidence} tone="flare" className="mt-2 h-1" />
            {rest.length > 0 && (
              <p className="mt-2 text-xs text-ink-300">
                {rest.map((a) => `${a.name} ${percent.format(a.confidence)}`).join(' · ')}
              </p>
            )}
          </div>
        </div>
      )}
      <div>
        <SectionTitle>{labels.cardsSeen}</SectionTitle>
        {model.opponentCards.length === 0 ? (
          <p className="text-sm text-ink-400">{labels.noCardsYet}</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {model.opponentCards.map((card) => (
              <li
                key={card.name}
                className="rounded-md border border-white/6 bg-ink-800 px-2 py-1 text-xs text-ink-100"
              >
                {card.name}
                {card.count > 1 && <span className="ml-1 font-mono text-flare-300">×{card.count}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

const DRAWS_UNAVAILABLE = {
  'no-deck': 'oddsNoDeck',
  'not-game-one': 'oddsNotGameOne',
  'attached-late': 'oddsAttachedLate',
  'deck-mismatch': 'oddsDeckMismatch',
  'order-known': 'oddsOrderKnown',
  waiting: 'oddsWaiting',
} as const satisfies Record<DrawsUnavailableReason, keyof OverlayLabels>;

const DrawsPanel = ({ model, labels, percent }: PanelProps) => (
  <div>
    <div className="mb-2 flex items-baseline justify-between">
      <SectionTitle>{labels.nextDraw}</SectionTitle>
      {model.librarySize !== undefined && (
        <span className="text-[0.6875rem] text-ink-400">
          {interpolate(labels.library, { n: model.librarySize })}
        </span>
      )}
    </div>
    {model.draws.length === 0 && model.drawsUnavailable && (
      <p role="status" className="text-sm text-ink-400">
        {labels[DRAWS_UNAVAILABLE[model.drawsUnavailable]]}
      </p>
    )}
    <ul className="space-y-1">
      {model.draws.map((draw) => (
        <li key={draw.card} className="group relative overflow-hidden rounded-lg px-2.5 py-1.5">
          <Bar value={Math.max(0.04, draw.nextDraw)} tone="lens" className="absolute inset-0 h-full" />
          <span className="relative flex items-center justify-between gap-3 text-sm">
            <span className="truncate text-ink-100">{draw.card}</span>
            <span className="flex shrink-0 items-baseline gap-2">
              <span className="text-[0.6875rem] text-ink-400">
                {interpolate(labels.copiesLeft, { n: draw.copiesLeft })}
              </span>
              <span className="w-10 text-right font-mono text-lens-300 tabular-nums">
                {percent.format(draw.nextDraw)}
              </span>
            </span>
          </span>
        </li>
      ))}
    </ul>
  </div>
);
