import {
  type Archetype,
  type CardEntry,
  currentList,
  type Deck,
  type DeckMatchups,
  deckRevisionStats,
  deckSize,
  type Format,
  FormatSchema,
  formatDisplayName,
  type Match,
  parseDecklist,
  playDrawSplit,
  type RevisionStats,
} from '@taplens/shared';
import { interpolate, type Locale, plural } from '@taplens/shared/i18n';
import { isOtherArchetype } from '@taplens/shared/other-archetype';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Select } from '../../components/Select';
import type { ExtensionMessages } from '../../locales';
import { DeckDeepDive } from './DeckDeepDive';
import { type DeckRow, deckFormats, deckRows, filterDeckRows, winRateTrend } from './deck-insights';
import { downloadDeckPdf, type PdfLoader, type PdfPublisher } from './deck-pdf';
import { type ShareCardLoader, SharePanel } from './SharePanel';
import { WinRateTrend } from './WinRateTrend';

type Strings = ExtensionMessages['dashboard'];

/** Deck operations the panel needs (typed background messages in production). */
export interface DecksApi {
  renameDeck(input: { id: string; name: string }): Promise<void>;
  setRevisionRemoved(input: { deckId: string; revisionId: string; removed: CardEntry[] }): Promise<void>;
  /** The deck's matchup plans, for its PDF (saved guides and recorded swaps). */
  listMatchups(deckId: string): Promise<DeckMatchups>;
  /** Which of the player's cards are lands, as learnt in play (ADR-0062). */
  landTypes?(): Promise<Readonly<Record<string, boolean>>>;
  /** Deck management (ADR-0062): file a deck under another format; merge it into another deck. */
  setDeckFormat?(input: { id: string; format: Format }): Promise<void>;
  mergeDecks?(input: { from: string; into: string }): Promise<void>;
}

const control = 'min-h-11 rounded-xl border border-ink-50/10 bg-ink-800 px-3 text-sm text-ink-50';
const button =
  'min-h-11 cursor-pointer rounded-full border border-ink-50/10 px-4 text-sm text-ink-100 transition hover:bg-ink-50/5 focus-visible:outline-2 focus-visible:outline-lens-400 disabled:cursor-not-allowed disabled:opacity-60';
const primary =
  'min-h-11 cursor-pointer rounded-full bg-lens-400 px-4 text-sm font-semibold text-ink-950 transition hover:bg-lens-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lens-400';
const card = 'rounded-2xl border border-ink-50/8 bg-ink-900 p-4';
const cardDomId = (deckId: string) => `deck-card-${deckId}`;

/** "+2 Play with Fire · −2 Rift Bolt": the card diff of a revision. */
export const diffLabel = (revision: Pick<RevisionStats, 'added' | 'removed'>): string =>
  [
    ...revision.added.map((e) => `+${e.count} ${e.name}`),
    ...revision.removed.map((e) => `−${e.count} ${e.name}`),
  ].join(' · ');

/** "5–0", or "5–1–1" with draws: the record as players share it. */
const shortRecord = (r: { wins: number; losses: number; draws: number }) =>
  r.draws > 0 ? `${r.wins}–${r.losses}–${r.draws}` : `${r.wins}–${r.losses}`;
/** "devhook.it" from the configured publisher URL (the URL itself when it cannot be read). */
const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

const Badge = ({ deck, s }: { deck: Deck; s: Strings }) =>
  deck.origin === 'detected' || deck.origin === 'synced' ? (
    <span className="rounded-full bg-lens-400/15 px-2 py-0.5 text-xs text-lens-300">
      {deck.origin === 'detected' ? s.detected : s.synced}
    </span>
  ) : null;

/** Win rate as a thin bar (one hue; the number beside it carries the value). */
const RateBar = ({ rate }: { rate: number | null }) => (
  <span aria-hidden="true" className="relative block h-1.5 w-full overflow-hidden rounded-full bg-ink-50/8">
    <span
      className="absolute inset-y-0 left-0 rounded-full bg-lens-600"
      style={{ width: `${Math.round((rate ?? 0) * 100)}%` }}
    />
  </span>
);

const RemovedEditor = ({
  strings: s,
  deckId,
  row,
  api,
  onSaved,
}: {
  strings: Strings;
  deckId: string;
  row: RevisionStats & { revisionId: string };
  api: DecksApi;
  onSaved: () => Promise<void>;
}) => {
  const id = useId();
  const [text, setText] = useState(row.removed.map((e) => `${e.count} ${e.name}`).join('\n'));
  const [problem, setProblem] = useState<string | null>(null);
  const save = async () => {
    const parsed = parseDecklist(text);
    if (parsed.problems.length > 0) {
      setProblem(
        interpolate(s.cardsOutInvalid, { lines: parsed.problems.map((p) => String(p.line)).join(', ') }),
      );
      return;
    }
    setProblem(null);
    const removed = [...parsed.mainboard, ...parsed.sideboard].slice(0, 30);
    await api.setRevisionRemoved({ deckId, revisionId: row.revisionId, removed }).catch(() => undefined);
    await onSaved();
  };
  return (
    <details className="text-sm">
      <summary className="min-h-11 cursor-pointer py-2 text-ink-200">{s.cardsOut}</summary>
      <div className="grid gap-2 pb-2">
        <label htmlFor={id} className="text-xs text-ink-300">
          {s.cardsOutHint}
        </label>
        <textarea
          id={id}
          rows={3}
          className={`${control} py-2 font-mono`}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {problem && (
          <p role="alert" className="text-xs text-ink-100">
            {problem}
          </p>
        )}
        <button type="button" className={`${button} justify-self-start`} onClick={() => void save()}>
          {s.save}
        </button>
      </div>
    </details>
  );
};

/** One list of the decklist: copies right-aligned in mono, names beside them. */
const CardList = ({
  title,
  entries,
  empty,
}: {
  title: string;
  entries: readonly CardEntry[];
  empty?: string;
}) => (
  <div>
    <h4 className="mb-1 text-xs font-semibold text-ink-100">{title}</h4>
    {entries.length === 0 ? (
      <p className="text-sm text-ink-300">{empty}</p>
    ) : (
      <ul className="space-y-1 text-sm text-ink-200">
        {entries.map((e) => (
          <li key={e.name} className="flex gap-2">
            <span
              className="shrink-0 text-right font-mono tabular-nums text-ink-100"
              style={{ width: '1.5rem' }}
            >
              {e.count}
            </span>
            <span>{e.name}</span>
          </li>
        ))}
      </ul>
    )}
  </div>
);

const DeckDetail = ({
  s,
  locale,
  row,
  decks,
  matches,
  archetypes,
  percent,
  api,
  onChanged,
  onBack,
  onOpenGuide,
  formatDate,
  pdf,
  loadShareCard,
}: {
  s: Strings;
  locale: Locale;
  row: DeckRow;
  /** Every deck: the ones this deck can be merged into. */
  decks: readonly Deck[];
  matches: readonly Match[];
  archetypes: readonly Archetype[];
  percent: (rate: number | null) => string;
  api: DecksApi;
  onChanged: () => Promise<void>;
  onBack: () => void;
  onOpenGuide?: (deckId: string) => void;
  formatDate: (date: Date) => string;
  pdf: PdfPublisher & { loadPdf?: PdfLoader };
  loadShareCard?: ShareCardLoader;
}) => {
  const { deck, record } = row;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const nameId = useId();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(deck.name);
  const [pdfState, setPdfState] = useState<'idle' | 'busy' | 'error'>('idle');
  const [sharing, setSharing] = useState(false);
  const [managing, setManaging] = useState(false);
  const [mergeInto, setMergeInto] = useState('');
  const [confirmingMerge, setConfirmingMerge] = useState(false);
  useEffect(() => headingRef.current?.focus(), []);

  const own = useMemo(() => matches.filter((m) => m.deckId === deck.id), [matches, deck.id]);
  const trend = useMemo(() => winRateTrend(own), [own]);
  const split = useMemo(() => playDrawSplit(own), [own]);
  const archetypeName = (id: string) =>
    id === 'unassigned'
      ? s.unknownArchetype
      : isOtherArchetype(id)
        ? s.otherArchetype
        : (archetypes.find((a) => a.id === id)?.name ?? id);
  const revisions = deckRevisionStats(deck, matches);
  const main = currentList(deck);
  const signed = (delta: number | null) =>
    delta === null ? '—' : `${delta > 0 ? '+' : delta < 0 ? '−' : '±'}${percent(Math.abs(delta))}`;
  const recordText = interpolate(s.record, {
    wins: String(record.wins),
    losses: String(record.losses),
    draws: String(record.draws),
  });

  const rename = async () => {
    const next = name.trim();
    if (next.length === 0) return;
    await api.renameDeck({ id: deck.id, name: next }).catch(() => undefined);
    setRenaming(false);
    await onChanged();
  };
  // Deck management (ADR-0062): the format the deck is filed under; merging it into another deck.
  const others = decks.filter((d) => d.id !== deck.id).sort((a, b) => a.name.localeCompare(b.name));
  const target = others.find((d) => d.id === mergeInto);
  const changeFormat = async (format: Format) => {
    await api.setDeckFormat?.({ id: deck.id, format }).catch(() => undefined);
    await onChanged();
  };
  const merge = async () => {
    if (!target) return;
    setConfirmingMerge(false);
    await api.mergeDecks?.({ from: deck.id, into: target.id }).catch(() => undefined);
    await onChanged();
    onBack();
  };
  const exportPdf = async () => {
    setPdfState('busy');
    try {
      const { plans } = await api.listMatchups(deck.id);
      await downloadDeckPdf(deck, plans, s, { ...pdf, archetypeName });
      setPdfState('idle');
    } catch {
      setPdfState('error');
    }
  };

  return (
    <article aria-labelledby={`${nameId}-title`} className="space-y-4">
      <div className={`${card} space-y-3`}>
        <button type="button" className={`${button} inline-flex items-center gap-1`} onClick={onBack}>
          <span aria-hidden="true">←</span> {s.backToDecks}
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <h2
            id={`${nameId}-title`}
            ref={headingRef}
            tabIndex={-1}
            className="font-display text-xl font-semibold text-ink-50 outline-none"
          >
            {deck.name}
          </h2>
          <span className="rounded-full bg-ink-50/8 px-2 py-0.5 text-xs text-ink-200">
            {formatDisplayName(deck.format)}
          </span>
          <Badge deck={deck} s={s} />
          {deck.folder && <span className="text-xs text-ink-300">{deck.folder}</span>}
        </div>
        {renaming ? (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void rename();
            }}
          >
            <label htmlFor={nameId} className="grid gap-1 text-xs text-ink-300">
              {s.deckName}
              <input
                id={nameId}
                className={control}
                value={name}
                maxLength={120}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button type="submit" className={button}>
              {s.save}
            </button>
            <button type="button" className={button} onClick={() => setRenaming(false)}>
              {s.cancel}
            </button>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            {onOpenGuide && (
              <button type="button" className={primary} onClick={() => onOpenGuide(deck.id)}>
                {s.editGuide}
              </button>
            )}
            <button
              type="button"
              className={button}
              disabled={pdfState === 'busy'}
              onClick={() => void exportPdf()}
            >
              {s.exportPdf}
            </button>
            <button
              type="button"
              className={button}
              aria-expanded={sharing}
              onClick={() => setSharing(!sharing)}
            >
              {s.shareImage}
            </button>
            <button
              type="button"
              className={button}
              onClick={() => {
                setName(deck.name);
                setRenaming(true);
              }}
            >
              {s.rename}
            </button>
            {(api.setDeckFormat || api.mergeDecks) && (
              <button
                type="button"
                className={button}
                aria-expanded={managing}
                onClick={() => setManaging(!managing)}
              >
                {s.manageDeck}
              </button>
            )}
          </div>
        )}
        {managing && (
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-ink-50/8 p-3">
            {api.setDeckFormat && (
              <Select
                label={s.filterFormat}
                value={deck.format}
                options={FormatSchema.options.map((f) => ({ value: f, label: formatDisplayName(f) }))}
                onChange={(f) => void changeFormat(f)}
                className="w-48"
              />
            )}
            {api.mergeDecks && others.length > 0 && (
              <>
                <Select
                  label={s.mergeInto}
                  value={mergeInto}
                  options={[
                    { value: '', label: '—' },
                    ...others.map((d) => ({ value: d.id, label: d.name })),
                  ]}
                  onChange={(id) => {
                    setMergeInto(id);
                    setConfirmingMerge(false);
                  }}
                  className="w-56"
                />
                <button
                  type="button"
                  className={button}
                  disabled={!target}
                  onClick={() => setConfirmingMerge(true)}
                >
                  {s.mergeAction}
                </button>
              </>
            )}
            {confirmingMerge && target && (
              <div role="alert" className="w-full space-y-2">
                <p className="text-sm text-ink-100">
                  {plural(
                    locale,
                    row.played,
                    { one: s.mergeConfirmOne, other: s.mergeConfirm },
                    { into: target.name, name: deck.name },
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={primary} onClick={() => void merge()}>
                    {s.mergeConfirmAction}
                  </button>
                  <button type="button" className={button} onClick={() => setConfirmingMerge(false)}>
                    {s.cancel}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        {pdfState === 'error' && (
          <p role="alert" className="text-sm text-ink-100">
            {s.pdfError}
          </p>
        )}
        {sharing && (
          <SharePanel
            s={s}
            fileName={deck.name}
            card={{
              deckName: deck.name,
              format: formatDisplayName(deck.format),
              stats: [
                { label: s.colRecord, value: shortRecord(record) },
                { label: s.statWinRate, value: percent(record.winRate) },
                { label: s.onThePlay, value: percent(split.onThePlay.winRate) },
                { label: s.onTheDraw, value: percent(split.onTheDraw.winRate) },
              ],
              mainTitle: interpolate(s.pdfMain, { n: String(deckSize(main)) }),
              main,
              sideTitle: interpolate(s.pdfSide, { n: String(deckSize(deck.sideboard)) }),
              side: deck.sideboard,
              more: (n) => interpolate(s.shareMore, { n: String(n) }),
              credit: `${pdf.publisher} · ${hostOf(pdf.publisherUrl)}`,
            }}
            alt={interpolate(s.sharePreview, {
              name: deck.name,
              record: shortRecord(record),
              rate: percent(record.winRate),
            })}
            {...(loadShareCard ? { load: loadShareCard } : {})}
          />
        )}
      </div>

      <dl className="grid grid-cols-3 gap-3">
        {[
          [s.statMatches, String(row.played)],
          [s.statWinRate, percent(record.winRate)],
          [s.colRecord, recordText],
        ].map(([label, value]) => (
          <div key={label} className={card}>
            <dt className="text-xs tracking-wide text-ink-300 uppercase">{label}</dt>
            <dd className="mt-1 font-display text-2xl font-semibold tabular-nums text-ink-50">{value}</dd>
          </div>
        ))}
      </dl>

      <WinRateTrend s={s} locale={locale} points={trend} percent={percent} formatDate={formatDate} />

      <DeckDeepDive
        s={s}
        deck={deck}
        matches={own}
        percent={percent}
        archetypeName={archetypeName}
        {...(api.landTypes ? { landTypes: api.landTypes } : {})}
      />

      <section aria-labelledby={`${nameId}-list`} className={`${card} space-y-3`}>
        <h3 id={`${nameId}-list`} className="font-display text-sm font-semibold text-ink-50">
          {s.decklist}
        </h3>
        <div className="grid gap-4 @2xl:grid-cols-2">
          <CardList
            title={interpolate(s.pdfMain, { n: String(deckSize(main)) })}
            entries={main}
            empty={s.pickNoMain}
          />
          <CardList
            title={interpolate(s.pdfSide, { n: String(deckSize(deck.sideboard)) })}
            entries={deck.sideboard}
            empty={s.pickNoSideboard}
          />
        </div>
      </section>

      <details className={card}>
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-display text-sm font-semibold text-ink-50">
          {s.cardChanges}
        </summary>
        <div className="pt-2">
          {revisions.length === 1 ? (
            <p className="text-sm text-ink-300">{s.noRevisions}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[32rem] text-left text-sm">
                <thead className="text-xs text-ink-300">
                  <tr>
                    {[s.colList, s.colMatches, s.colWinRate, s.colDelta].map((h) => (
                      <th key={h} scope="col" className="px-2 py-2 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {revisions.map((r) => (
                    <tr
                      key={r.revisionId ?? 'base'}
                      className="border-t border-ink-50/5 align-top text-ink-100"
                    >
                      <td className="px-2 py-2">
                        {r.revisionId === null ? s.savedList : diffLabel(r)}
                        {r.revisionId !== null && (
                          <RemovedEditor
                            strings={s}
                            deckId={deck.id}
                            row={{ ...r, revisionId: r.revisionId }}
                            api={api}
                            onSaved={onChanged}
                          />
                        )}
                      </td>
                      <td className="px-2 py-2 font-mono tabular-nums">
                        {r.record.wins + r.record.losses + r.record.draws}
                      </td>
                      <td className="px-2 py-2 font-mono tabular-nums">{percent(r.record.winRate)}</td>
                      <td className="px-2 py-2 font-mono tabular-nums">{signed(r.delta)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </details>
    </article>
  );
};

/**
 * Decks (ADR-0037): one clean list, filtered by format and searched by name, folder or card; each
 * deck a compact card (format, record, win-rate bar, matches, last played). A deck opens its detail:
 * win-rate trend, win rate per opponent archetype, its decklist, its card changes (ADR-0019) and
 * quick actions (its sideboard guide, its 2-page PDF).
 */
export const DecksPanel = ({
  strings: s,
  locale,
  decks,
  matches,
  archetypes = [],
  percent,
  api,
  onChanged,
  formatDate,
  pdf,
  onOpenGuide,
  loadShareCard,
}: {
  strings: Strings;
  /** Picks each count's singular or plural form. */
  locale: Locale;
  decks: readonly Deck[];
  matches: readonly Match[];
  archetypes?: readonly Archetype[];
  percent: (rate: number | null) => string;
  api: DecksApi;
  onChanged: () => Promise<void>;
  formatDate: (date: Date) => string;
  pdf: PdfPublisher & { loadPdf?: PdfLoader };
  onOpenGuide?: (deckId: string) => void;
  /** The share-card renderer (separate chunk); tests inject a fake. */
  loadShareCard?: ShareCardLoader;
}) => {
  const headingId = useId();
  const searchId = useId();
  const [format, setFormat] = useState<Format | 'all'>('all');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const returnTo = useRef<string | null>(null);
  const rows = useMemo(() => deckRows(decks, matches), [decks, matches]);
  const formats = useMemo(() => deckFormats(decks), [decks]);
  const activeFormat = format === 'all' || formats.includes(format) ? format : 'all';
  const shown = useMemo(
    () => filterDeckRows(rows, { format: activeFormat, query }),
    [rows, activeFormat, query],
  );
  const open = rows.find((r) => r.deck.id === openId);

  // Back from a deck: focus lands on its card again (never lost).
  useEffect(() => {
    if (openId !== null || !returnTo.current) return;
    document.getElementById(cardDomId(returnTo.current))?.focus();
    returnTo.current = null;
  }, [openId]);

  if (open)
    return (
      <DeckDetail
        s={s}
        locale={locale}
        row={open}
        decks={decks}
        matches={matches}
        archetypes={archetypes}
        percent={percent}
        api={api}
        onChanged={onChanged}
        onBack={() => {
          returnTo.current = open.deck.id;
          setOpenId(null);
        }}
        formatDate={formatDate}
        pdf={pdf}
        {...(onOpenGuide ? { onOpenGuide } : {})}
        {...(loadShareCard ? { loadShareCard } : {})}
      />
    );

  const pill = (value: Format | 'all', label: string) => (
    <button
      key={value}
      type="button"
      aria-pressed={value === activeFormat}
      className={`min-h-11 cursor-pointer rounded-full border px-4 text-sm transition focus-visible:outline-2 focus-visible:outline-lens-400 ${
        value === activeFormat
          ? 'border-lens-400/50 bg-lens-400/15 font-semibold text-lens-300'
          : 'border-ink-50/10 text-ink-100 hover:bg-ink-50/5'
      }`}
      onClick={() => setFormat(value)}
    >
      {label}
    </button>
  );

  return (
    <section aria-labelledby={headingId} className={`${card} space-y-4`}>
      <h2 id={headingId} className="font-display text-base font-semibold text-ink-50">
        {s.decksTitle}
      </h2>
      {decks.length === 0 ? (
        <p className="text-sm text-ink-300">{s.noDecks}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <fieldset className="flex flex-wrap gap-2">
              <legend className="sr-only">{s.filterFormat}</legend>
              {pill('all', s.all)}
              {formats.map((f) => pill(f, formatDisplayName(f)))}
            </fieldset>
            <label htmlFor={searchId} className="grid w-full max-w-xs gap-1 text-xs text-ink-300">
              {s.searchDecks}
              <input
                id={searchId}
                type="search"
                className={control}
                placeholder={s.searchPlaceholder}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          </div>
          <p aria-live="polite" className="sr-only">
            {plural(locale, shown.length, { one: s.decksShownOne, other: s.decksShown })}
          </p>
          {shown.length === 0 ? (
            <p className="text-sm text-ink-300">{s.decksFiltered}</p>
          ) : (
            <ul className="grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3">
              {shown.map((row) => (
                <li key={row.deck.id}>
                  <button
                    id={cardDomId(row.deck.id)}
                    type="button"
                    className="grid h-full w-full cursor-pointer gap-2 rounded-2xl border border-ink-50/8 bg-ink-950/40 p-4 text-left transition duration-200 ease-lens hover:bg-ink-50/5 focus-visible:outline-2 focus-visible:outline-lens-400"
                    onClick={() => setOpenId(row.deck.id)}
                  >
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink-50">{row.deck.name}</span>
                      <Badge deck={row.deck} s={s} />
                    </span>
                    <span className="flex flex-wrap gap-x-2 text-xs text-ink-300">
                      <span>{formatDisplayName(row.deck.format)}</span>
                      {row.deck.folder && <span>· {row.deck.folder}</span>}
                    </span>
                    <span className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-mono tabular-nums text-ink-100">
                        {interpolate(s.record, {
                          wins: String(row.record.wins),
                          losses: String(row.record.losses),
                          draws: String(row.record.draws),
                        })}
                      </span>
                      <span className="text-ink-200">
                        {plural(
                          locale,
                          row.played,
                          { one: s.deckSummaryOne, other: s.deckSummary },
                          { rate: percent(row.record.winRate) },
                        )}
                      </span>
                    </span>
                    <RateBar rate={row.record.winRate} />
                    <span className="text-xs text-ink-300">
                      {row.lastPlayed
                        ? interpolate(s.lastPlayed, { date: formatDate(new Date(row.lastPlayed)) })
                        : s.neverPlayed}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
};
