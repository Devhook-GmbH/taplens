import { type KeyboardEvent, useCallback, useId, useMemo, useState } from 'react';
import { LensIcon } from '../icons/LensIcon';
import { type OverlayLabels, type OverlayLocale, overlayLabels } from './labels';
import type { OverlayTab, OverlayViewModel } from './types';

export interface OverlayProps {
  readonly model: OverlayViewModel;
  readonly locale?: OverlayLocale;
  readonly labels?: OverlayLabels;
  /** Controlled collapsed state. Omit to let the component manage it. */
  readonly collapsed?: boolean;
  readonly defaultCollapsed?: boolean;
  readonly onCollapsedChange?: (collapsed: boolean) => void;
  /** `fixed` pins to the viewport corner (extension); `inline` flows in the page (landing demo). */
  readonly placement?: 'fixed' | 'inline';
  readonly defaultTab?: OverlayTab;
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
}: OverlayProps) => {
  const [collapsedState, setCollapsedState] = useState(defaultCollapsed);
  const [tab, setTab] = useState<OverlayTab>(defaultTab);
  const collapsed = collapsedProp ?? collapsedState;
  const panelId = useId();
  const percent = useMemo(
    () => new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }),
    [locale],
  );

  const setCollapsed = useCallback(
    (next: boolean) => {
      setCollapsedState(next);
      onCollapsedChange?.(next);
    },
    [onCollapsedChange],
  );

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') setCollapsed(true);
  };

  const position = placement === 'fixed' ? 'fixed right-4 bottom-4 z-[2147483000]' : 'relative';
  const inGame = model.status !== 'idle';

  if (collapsed) {
    return (
      <div className={cx(position, 'font-sans')}>
        <button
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
      aria-label="TapLens"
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
              {labels.game(model.gameNumber)}
              {model.onThePlay !== undefined && (
                <span className="font-normal text-ink-300">
                  · {model.onThePlay ? labels.onThePlay : labels.onTheDraw}
                </span>
              )}
            </p>
          ) : (
            <p className="text-sm font-semibold tracking-tight text-ink-200">{labels.idle}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          aria-label={labels.collapse}
          aria-expanded={true}
          className="grid size-8 cursor-pointer place-items-center rounded-full text-ink-300 transition duration-200 ease-lens hover:bg-white/6 hover:text-ink-50 focus-visible:outline-2 focus-visible:outline-lens-400"
        >
          <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
            <path d="M3.5 8h9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      {!inGame ? (
        <p className="px-4 pb-5 text-sm leading-relaxed text-ink-300">{labels.idleHint}</p>
      ) : (
        <>
          <div
            role="tablist"
            className="mx-4 mb-3 grid grid-cols-2 rounded-full bg-ink-800 p-1 text-xs font-medium"
          >
            {(['opponent', 'draws'] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className={cx(
                  'cursor-pointer rounded-full px-3 py-1.5 transition duration-300 ease-lens focus-visible:outline-2 focus-visible:outline-lens-400',
                  tab === value ? 'bg-ink-600 text-ink-50 shadow-sm' : 'text-ink-300 hover:text-ink-100',
                )}
              >
                {value === 'opponent' ? labels.opponentTab : labels.drawsTab}
              </button>
            ))}
          </div>

          <div role="tabpanel" className="max-h-[min(60vh,26rem)] overflow-y-auto px-4 pb-4">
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
  <h3 className="mb-2 text-[0.6875rem] font-semibold tracking-[0.12em] text-ink-400 uppercase">{children}</h3>
);

const OpponentPanel = ({ model, labels, percent }: PanelProps) => {
  const [top, ...rest] = model.archetypes;
  return (
    <div className="space-y-4">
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

const DrawsPanel = ({ model, labels, percent }: PanelProps) => (
  <div>
    <div className="mb-2 flex items-baseline justify-between">
      <SectionTitle>{labels.nextDraw}</SectionTitle>
      {model.librarySize !== undefined && (
        <span className="text-[0.6875rem] text-ink-400">{labels.library(model.librarySize)}</span>
      )}
    </div>
    <ul className="space-y-1">
      {model.draws.map((draw) => (
        <li key={draw.card} className="group relative overflow-hidden rounded-lg px-2.5 py-1.5">
          <Bar value={Math.max(0.04, draw.nextDraw)} tone="lens" className="absolute inset-0 h-full" />
          <span className="relative flex items-center justify-between gap-3 text-sm">
            <span className="truncate text-ink-100">{draw.card}</span>
            <span className="flex shrink-0 items-baseline gap-2">
              <span className="text-[0.6875rem] text-ink-400">{labels.copiesLeft(draw.copiesLeft)}</span>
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
