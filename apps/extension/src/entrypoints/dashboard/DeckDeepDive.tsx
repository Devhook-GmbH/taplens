import {
  type CardPerformance,
  type Confidence,
  cardPerformance,
  type Deck,
  deckGameSamples,
  filterGames,
  type GameFilter,
  type Interval,
  type LandTypes,
  LOW_SAMPLE,
  landCurve,
  landLookup,
  type Match,
  matchupBreakdown,
  mulliganCurve,
  playDrawRates,
  type RateStat,
} from '@taplens/shared';
import { interpolate } from '@taplens/shared/i18n';
import { type KeyboardEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ExtensionMessages } from '../../locales';

type Strings = ExtensionMessages['dashboard'];
type Percent = (rate: number | null) => string;

const panel = 'space-y-3 rounded-xl bg-ink-950/40 p-3';
const subtle = 'block text-xs text-ink-300';

const signed = (percent: Percent, x: number) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${percent(Math.abs(x))}`;

/** The 95% range under a number: compact on screen, spelled out for screen readers and on hover. */
const Range = ({
  s,
  interval,
  format,
}: {
  s: Strings;
  interval: Interval | null;
  format: (x: number) => string;
}) => {
  if (!interval) return null;
  const low = format(interval.low);
  const high = format(interval.high);
  const label = interpolate(s.ciRange, { low, high });
  return (
    <span className={subtle} title={label}>
      <span className="sr-only">{label}</span>
      <span aria-hidden="true">
        {low} – {high}
      </span>
    </span>
  );
};

const confidenceLabel = (s: Strings, c: Confidence) =>
  c === 'high' ? s.confidenceHigh : c === 'medium' ? s.confidenceMedium : s.confidenceLow;

/** Calm confidence badge: only "high" carries the accent; "low" recedes. */
const ConfidenceBadge = ({ s, level }: { s: Strings; level: Confidence }) => (
  <span
    className={`inline-block rounded-full px-2 py-0.5 text-xs ${
      level === 'high'
        ? 'bg-lens-400/15 text-lens-300'
        : level === 'medium'
          ? 'bg-ink-50/8 text-ink-200'
          : 'border border-ink-50/10 text-ink-300'
    }`}
  >
    {confidenceLabel(s, level)}
  </span>
);

const spoken = (s: Strings, percent: Percent, label: string, stat: RateStat) =>
  interpolate(s.rateOver, {
    label,
    rate: percent(stat.rate),
    n: String(stat.n),
    low: percent(stat.interval?.low ?? null),
    high: percent(stat.interval?.high ?? null),
  });

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

/**
 * Rates as horizontal bars, the same anatomy as WinRateBars: one hue (lens-600; a low sample in a
 * muted ink), its 95% range as a pale band along the bar's foot, value and n at the tip. The
 * screen-reader line carries everything the bars show.
 */
const RateRows = ({
  s,
  percent,
  rows,
}: {
  s: Strings;
  percent: Percent;
  rows: readonly { readonly key: string; readonly label: string; readonly stat: RateStat }[];
}) => (
  <ul className="space-y-2">
    {rows.map(({ key, label, stat }) => (
      <li key={key} className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-3">
        <span className="sr-only">{spoken(s, percent, label, stat)}</span>
        <span aria-hidden="true" className="truncate text-sm text-ink-200">
          {label}
        </span>
        <span aria-hidden="true" className="flex items-center gap-2">
          <span className="relative h-5 flex-1">
            <span
              className={`absolute inset-y-0 left-0 rounded-r-[4px] ${stat.confidence === 'low' ? 'bg-ink-600' : 'bg-lens-600'}`}
              style={{ width: pct(stat.rate ?? 0) }}
            />
            {stat.interval && (
              <span
                className="absolute bottom-0 h-1.5 rounded-full bg-ink-300"
                style={{ left: pct(stat.interval.low), width: pct(stat.interval.high - stat.interval.low) }}
              />
            )}
          </span>
          <span className="w-24 shrink-0 text-right font-mono text-xs tabular-nums text-ink-200">
            {percent(stat.rate)} · {interpolate(s.sampleSize, { n: String(stat.n) })}
          </span>
        </span>
      </li>
    ))}
  </ul>
);

const PlayDrawStrip = ({
  s,
  percent,
  rates,
}: {
  s: Strings;
  percent: Percent;
  rates: ReturnType<typeof playDrawRates>;
}) => (
  <div className={panel}>
    <h4 className="text-xs font-semibold text-ink-100">{s.statPlayDraw}</h4>
    <RateRows
      s={s}
      percent={percent}
      rows={[
        { key: 'play', label: s.onThePlay, stat: rates.onThePlay },
        { key: 'draw', label: s.onTheDraw, stat: rates.onTheDraw },
      ]}
    />
  </div>
);

const MulliganStrip = ({
  s,
  percent,
  curve,
}: {
  s: Strings;
  percent: Percent;
  curve: ReturnType<typeof mulliganCurve>;
}) => (
  <div className={panel}>
    <h4 className="text-xs font-semibold text-ink-100">{s.mulliganTitle}</h4>
    {curve.recorded === 0 ? (
      <p className="text-xs text-ink-300">{s.mulliganMissing}</p>
    ) : (
      <RateRows
        s={s}
        percent={percent}
        rows={curve.buckets.map(({ hand, stat }) => ({
          key: hand,
          label: interpolate(s.handOf, { n: hand }),
          stat,
        }))}
      />
    )}
  </div>
);

const LandStrip = ({
  s,
  percent,
  curve,
}: {
  s: Strings;
  percent: Percent;
  curve: ReturnType<typeof landCurve>;
}) => (
  <div className={panel}>
    <h4 className="text-xs font-semibold text-ink-100">{s.landsTitle}</h4>
    {curve.recorded === 0 ? (
      <p className="text-xs text-ink-300">{s.landsMissing}</p>
    ) : (
      <RateRows
        s={s}
        percent={percent}
        rows={curve.buckets.map(({ lands, stat }) => ({
          key: lands,
          label: interpolate(s.landsOf, { n: lands }),
          stat,
        }))}
      />
    )}
  </div>
);

const Pill = ({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    aria-pressed={pressed}
    className={`min-h-11 cursor-pointer rounded-full border px-4 text-sm transition focus-visible:outline-2 focus-visible:outline-lens-400 ${
      pressed
        ? 'border-lens-400/50 bg-lens-400/15 font-semibold text-lens-300'
        : 'border-ink-50/10 text-ink-100 hover:bg-ink-50/5'
    }`}
    onClick={onClick}
  >
    {children}
  </button>
);

type SortKey = 'name' | 'games' | 'opening' | 'inHandRate' | 'notInHandRate' | 'delta';
interface Sort {
  readonly key: SortKey;
  readonly dir: 'asc' | 'desc';
}

const sortValue = (c: CardPerformance, key: SortKey): number | null => {
  switch (key) {
    case 'games':
      return c.inHand.n;
    case 'opening':
      return c.openingHand?.rate ?? null;
    case 'inHandRate':
      return c.inHand.rate;
    case 'notInHandRate':
      return c.notInHand.rate;
    case 'delta':
      return c.delta;
    default:
      return null;
  }
};

/** Sorted copy; a missing value always sinks to the bottom, whatever the direction. */
export const sortCards = (cards: readonly CardPerformance[], sort: Sort): CardPerformance[] =>
  [...cards].sort((a, b) => {
    const sign = sort.dir === 'asc' ? 1 : -1;
    if (sort.key === 'name') return sign * a.name.localeCompare(b.name);
    const x = sortValue(a, sort.key);
    const y = sortValue(b, sort.key);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return sign * (x - y) || b.inHand.n - a.inHand.n || a.name.localeCompare(b.name);
  });

const RateCell = ({ s, percent, stat }: { s: Strings; percent: Percent; stat: RateStat | null }) => (
  <td className="px-2 py-2 text-right font-mono tabular-nums">
    {percent(stat?.rate ?? null)}
    {stat && <Range s={s} interval={stat.interval} format={(x) => percent(x)} />}
  </td>
);

const CardTable = ({
  s,
  percent,
  samples,
  clean,
  older,
}: {
  s: Strings;
  percent: Percent;
  samples: ReturnType<typeof deckGameSamples>;
  /** Games of the deck with their hands recorded / with only the older "cards seen" (any filter). */
  clean: number;
  older: number;
}) => {
  const [filter, setFilter] = useState<GameFilter>({ games: 'all', side: 'all' });
  const [hideLow, setHideLow] = useState(false);
  const [includeOlder, setIncludeOlder] = useState(false);
  const [sort, setSort] = useState<Sort>({ key: 'games', dir: 'desc' });
  const table = useMemo(
    () => cardPerformance(filterGames(samples, filter), { includeSeen: includeOlder }),
    [samples, filter, includeOlder],
  );
  const hasHands = table.withOpeningHand > 0;
  const rows = useMemo(
    () => sortCards(hideLow ? table.cards.filter((c) => c.confidence !== 'low') : table.cards, sort),
    [table, hideLow, sort],
  );
  if (clean === 0 && older === 0) return <p className="text-sm text-ink-300">{s.noCardData}</p>;
  const checkbox = (label: string, checked: boolean, onChange: (on: boolean) => void) => (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink-200">
      <input
        type="checkbox"
        className="size-4 cursor-pointer"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );

  const columns: { key: SortKey; label: string; align: 'left' | 'right' }[] = [
    { key: 'name', label: s.colCard, align: 'left' },
    { key: 'games', label: s.colInHand, align: 'right' },
    ...(hasHands ? [{ key: 'opening' as const, label: s.colOpeningHand, align: 'right' as const }] : []),
    { key: 'inHandRate', label: s.colInHandRate, align: 'right' },
    { key: 'notInHandRate', label: s.colNotInHandRate, align: 'right' },
    { key: 'delta', label: 'Δ', align: 'right' },
  ];
  const toggleSort = (key: SortKey) =>
    setSort((now) =>
      now.key === key
        ? { key, dir: now.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'name' ? 'asc' : 'desc' },
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">{s.filterGames}</legend>
          {(
            [
              ['all', s.all],
              ['g1', s.gameOne],
              ['post', s.postBoard],
            ] as const
          ).map(([value, label]) => (
            <Pill
              key={value}
              pressed={filter.games === value}
              onClick={() => setFilter({ ...filter, games: value })}
            >
              {label}
            </Pill>
          ))}
        </fieldset>
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">{s.filterSide}</legend>
          {(
            [
              ['all', s.all],
              ['play', s.onThePlay],
              ['draw', s.onTheDraw],
            ] as const
          ).map(([value, label]) => (
            <Pill
              key={value}
              pressed={filter.side === value}
              onClick={() => setFilter({ ...filter, side: value })}
            >
              {label}
            </Pill>
          ))}
        </fieldset>
        {checkbox(interpolate(s.hideLowSample, { n: String(LOW_SAMPLE) }), hideLow, setHideLow)}
        {older > 0 &&
          checkbox(interpolate(s.includeOlder, { n: String(older) }), includeOlder, setIncludeOlder)}
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-ink-300">{clean === 0 && !includeOlder ? s.noCardData : s.noCardsShown}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-sm">
            <thead className="text-xs text-ink-300">
              <tr>
                {columns.map((col) => (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={
                      sort.key === col.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'
                    }
                    className={`px-2 font-medium ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                  >
                    <button
                      type="button"
                      className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-md hover:text-ink-100 focus-visible:outline-2 focus-visible:outline-lens-400"
                      onClick={() => toggleSort(col.key)}
                    >
                      {col.label}
                      {sort.key === col.key && (
                        <span aria-hidden="true" className="text-ink-100">
                          {sort.dir === 'asc' ? '↑' : '↓'}
                        </span>
                      )}
                    </button>
                  </th>
                ))}
                <th scope="col" className="px-2 text-right font-medium">
                  {s.colConfidence}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const muted = c.confidence === 'low';
                const clear =
                  c.deltaInterval !== null && (c.deltaInterval.low > 0 || c.deltaInterval.high < 0);
                return (
                  <tr
                    key={c.name}
                    className={`border-t border-ink-50/5 align-top ${muted ? 'text-ink-300' : 'text-ink-100'}`}
                  >
                    <th scope="row" className="px-2 py-2 text-left font-normal">
                      {c.name}
                    </th>
                    <td className="px-2 py-2 text-right font-mono tabular-nums">{c.inHand.n}</td>
                    {hasHands && <RateCell s={s} percent={percent} stat={c.openingHand} />}
                    <RateCell s={s} percent={percent} stat={c.inHand} />
                    <RateCell s={s} percent={percent} stat={c.notInHand} />
                    <td
                      className={`px-2 py-2 text-right font-mono tabular-nums ${clear ? 'font-semibold text-ink-50' : ''}`}
                    >
                      {c.delta === null ? '—' : signed(percent, c.delta)}
                      <Range s={s} interval={c.deltaInterval} format={(x) => signed(percent, x)} />
                    </td>
                    <td className="px-2 py-2 text-right">
                      <ConfidenceBadge s={s} level={c.confidence} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="space-y-1 text-xs text-ink-300">
        <p>{interpolate(s.cardNotes, { n: String(LOW_SAMPLE) })}</p>
        {!hasHands && <p>{s.openingHandMissing}</p>}
      </div>
    </div>
  );
};

const MatchupTable = ({
  s,
  percent,
  rows,
  archetypeName,
}: {
  s: Strings;
  percent: Percent;
  rows: ReturnType<typeof matchupBreakdown>;
  archetypeName: (id: string) => string;
}) =>
  rows.length === 0 ? (
    <p className="text-sm text-ink-300">{s.noData}</p>
  ) : (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[32rem] text-sm">
        <thead className="text-xs text-ink-300">
          <tr>
            {[s.colOpponent, s.colMatches, s.colWinRate, s.onThePlay, s.onTheDraw].map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`px-2 py-2 font-medium ${i === 0 ? 'text-left' : 'text-right'}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.archetypeId}
              className={`border-t border-ink-50/5 align-top ${r.matches.confidence === 'low' ? 'text-ink-300' : 'text-ink-100'}`}
            >
              <th scope="row" className="px-2 py-2 text-left font-normal">
                {archetypeName(r.archetypeId)}
              </th>
              <td className="px-2 py-2 text-right font-mono tabular-nums">{r.matches.n + r.matches.draws}</td>
              <RateCell s={s} percent={percent} stat={r.matches} />
              {[r.onThePlay, r.onTheDraw].map((stat, i) => (
                <td key={i === 0 ? 'play' : 'draw'} className="px-2 py-2 text-right font-mono tabular-nums">
                  {percent(stat.rate)}
                  <span className={subtle}>{interpolate(s.sampleSize, { n: String(stat.n) })}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

const TABS = ['cards', 'matchups'] as const;
type Tab = (typeof TABS)[number];

/**
 * Deck deep dive: play/draw and mulligan win rates on top, then per-card performance (opening hand,
 * in hand / not in hand / Δ, filterable by game 1 vs post-board and play vs draw) and the matchup
 * table, as two tabs.
 * Every rate carries its sample size and 95% range; samples under LOW_SAMPLE are shown muted.
 */
export const DeckDeepDive = ({
  s,
  deck,
  matches,
  percent,
  archetypeName,
  landTypes,
}: {
  s: Strings;
  deck: Deck;
  matches: readonly Match[];
  percent: Percent;
  archetypeName: (id: string) => string;
  /** Which of the player's cards are lands, as learnt in play (ADR-0062); absent = basics only. */
  landTypes?: () => Promise<LandTypes>;
}) => {
  const id = useId();
  const [tab, setTab] = useState<Tab>('cards');
  const tabRefs = useRef(new Map<Tab, HTMLButtonElement>());
  const [lands, setLands] = useState<LandTypes>({});
  useEffect(() => {
    let live = true;
    landTypes?.()
      .then((types) => live && setLands(types))
      .catch(() => undefined); // basics only
    return () => {
      live = false;
    };
  }, [landTypes]);
  const isLand = useMemo(() => landLookup(lands), [lands]);
  const samples = useMemo(() => deckGameSamples(deck, matches, isLand), [deck, matches, isLand]);
  const landsCurve = useMemo(() => landCurve(samples), [samples]);
  const rates = useMemo(() => playDrawRates(samples), [samples]);
  const curve = useMemo(() => mulliganCurve(samples), [samples]);
  const matchups = useMemo(() => matchupBreakdown(deck.id, matches), [deck.id, matches]);
  const clean = useMemo(() => samples.filter((g) => g.source === 'hand').length, [samples]);
  const older = useMemo(() => samples.filter((g) => g.source === 'seen').length, [samples]);

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = TABS.indexOf(tab);
    const next =
      e.key === 'ArrowRight'
        ? TABS[(i + 1) % TABS.length]
        : e.key === 'ArrowLeft'
          ? TABS[(i - 1 + TABS.length) % TABS.length]
          : e.key === 'Home'
            ? TABS[0]
            : e.key === 'End'
              ? TABS[TABS.length - 1]
              : undefined;
    if (!next) return;
    e.preventDefault();
    setTab(next);
    tabRefs.current.get(next)?.focus();
  };

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="space-y-4 rounded-2xl border border-ink-50/8 bg-ink-900 p-4"
    >
      <div className="space-y-1">
        <h3 id={`${id}-title`} className="font-display text-sm font-semibold text-ink-50">
          {s.deepDive}
        </h3>
        {samples.length > 0 && (
          <p className="text-xs text-ink-300">
            {interpolate(s.deepDiveCoverage, { n: String(clean), total: String(samples.length) })}
          </p>
        )}
      </div>
      {samples.length === 0 && matchups.length === 0 ? (
        <p className="text-sm text-ink-300">{s.deepDiveEmpty}</p>
      ) : (
        <>
          {/* Game-level views need game results; matchups also work from match results alone. */}
          {samples.length > 0 && (
            <div className="grid gap-3 @2xl:grid-cols-2">
              <PlayDrawStrip s={s} percent={percent} rates={rates} />
              <MulliganStrip s={s} percent={percent} curve={curve} />
              <LandStrip s={s} percent={percent} curve={landsCurve} />
            </div>
          )}
          <div role="tablist" aria-label={s.deepDive} className="flex gap-2">
            {TABS.map((t) => (
              <button
                key={t}
                ref={(el) => {
                  if (el) tabRefs.current.set(t, el);
                }}
                type="button"
                role="tab"
                id={`${id}-tab-${t}`}
                aria-selected={tab === t}
                {...(tab === t ? { 'aria-controls': `${id}-panel-${t}` } : {})}
                tabIndex={tab === t ? 0 : -1}
                className={`min-h-11 cursor-pointer rounded-full px-4 text-sm transition focus-visible:outline-2 focus-visible:outline-lens-400 ${
                  tab === t ? 'bg-ink-50/8 font-semibold text-ink-50' : 'text-ink-300 hover:text-ink-100'
                }`}
                onClick={() => setTab(t)}
                onKeyDown={onTabKey}
              >
                {t === 'cards' ? s.tabCards : s.tabMatchups}
              </button>
            ))}
          </div>
          <div role="tabpanel" id={`${id}-panel-${tab}`} aria-labelledby={`${id}-tab-${tab}`}>
            {tab === 'cards' ? (
              <CardTable s={s} percent={percent} samples={samples} clean={clean} older={older} />
            ) : (
              <MatchupTable s={s} percent={percent} rows={matchups} archetypeName={archetypeName} />
            )}
          </div>
        </>
      )}
    </section>
  );
};
