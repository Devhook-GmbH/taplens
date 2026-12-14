import {
  type Archetype,
  type Backup,
  type Deck,
  type Format,
  FormatSchema,
  filterMatches,
  type GameResult,
  gameScore,
  type HistoryFilter,
  type Match,
  matchesToCsv,
  summarizePerformance,
} from '@taplens/shared';
import { interpolate, LOCALE_TAGS } from '@taplens/shared/i18n';
import { LensIcon } from '@taplens/ui';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { type LanguagePreference, useLocale } from '../../lib/i18n';
import type { BackupImportResult } from '../../lib/messaging';
import { extensionMessages } from '../../locales';
import { type DecksApi, DecksPanel } from './DecksPanel';
import { type GuidesApi, GuidesPanel } from './GuidesPanel';
import { WinRateBars, type WinRateRow } from './WinRateBars';

/** Background operations the dashboard needs (typed messages in production, fakes in tests). */
export interface DashboardApi extends GuidesApi, DecksApi {
  listMatches(): Promise<Match[]>;
  /** The player corrects what TapLens detected (ADR-0019). */
  setMatchFormat(input: { id: string; format: Format }): Promise<void>;
  setMatchDeck(input: { id: string; deckId: string }): Promise<void>;
  listDecks(): Promise<Deck[]>;
  deleteMatch(id: string): Promise<void>;
  exportBackup(): Promise<Backup>;
  importBackup(text: string): Promise<BackupImportResult>;
}

type Load =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; matches: Match[]; decks: Deck[] };
const PAGE = 50;
const RESULTS: readonly GameResult[] = ['win', 'loss', 'draw'];

const download = (name: string, type: string, content: string) => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};

export const Dashboard = ({
  api,
  language,
  languages,
  archetypes = [],
}: {
  api: DashboardApi;
  language: LanguagePreference;
  languages: readonly string[];
  /** Archetype catalogue (bundled seed today): names for charts and sideboard guides. */
  archetypes?: readonly Archetype[];
}) => {
  const { locale } = useLocale(language, languages);
  const s = extensionMessages[locale].dashboard;
  const tag = LOCALE_TAGS[locale];
  const percent = useMemo(() => {
    const f = new Intl.NumberFormat(tag, { style: 'percent', maximumFractionDigits: 0 });
    return (rate: number | null) => (rate === null ? '—' : f.format(rate));
  }, [tag]);
  const date = useMemo(
    () => new Intl.DateTimeFormat(tag, { dateStyle: 'medium', timeStyle: 'short' }),
    [tag],
  );

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [filter, setFilter] = useState<HistoryFilter>({});
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Match | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const ids = { deck: useId(), format: useId(), result: useId(), history: useId(), dialog: useId() };

  const refresh = useCallback(async () => {
    try {
      const [matches, decks] = await Promise.all([api.listMatches(), api.listDecks()]);
      setLoad({ status: 'ready', matches, decks });
    } catch {
      setLoad({ status: 'error' });
    }
  }, [api]);

  useEffect(() => {
    document.documentElement.lang = tag;
    document.title = s.title;
  }, [tag, s.title]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!pendingDelete || !dialog || dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, [pendingDelete]);

  const decks = load.status === 'ready' ? load.decks : [];
  const deckName = useMemo(() => new Map(decks.map((d) => [d.id, d.name])), [decks]);
  const all = load.status === 'ready' ? load.matches : [];
  const filtered = useMemo(() => filterMatches(all, filter), [all, filter]);
  const summary = useMemo(() => summarizePerformance(filtered), [filtered]);
  const rows = (
    map: ReadonlyMap<string, WinRateRow['record']>,
    name: (key: string) => string,
  ): WinRateRow[] => [...map].map(([key, record]) => ({ key, name: name(key), record }));

  const resultLabel = (r: GameResult | undefined) =>
    r === 'win' ? s.resultWin : r === 'loss' ? s.resultLoss : r === 'draw' ? s.resultDraw : s.resultNone;
  const formatLabel = (f: string) => f.charAt(0).toUpperCase() + f.slice(1);
  const sourceLabel: Record<NonNullable<Match['formatSource']>, string> = {
    protocol: s.sourceProtocol,
    'deck-size': s.sourceDeckSize,
    legality: s.sourceLegality,
    archetype: s.sourceArchetype,
    deck: s.sourceDeck,
    user: s.sourceUser,
  };
  const correct = async (change: Promise<void>) => {
    await change.catch(() => undefined);
    await refresh();
  };

  const setOne = <K extends keyof HistoryFilter>(key: K, value: string) => {
    setLimit(PAGE);
    setFilter((current) => {
      const next = { ...current };
      if (value === '*') delete next[key];
      else (next as Record<string, string>)[key] = value;
      return next;
    });
  };

  const confirmDelete = async () => {
    const target = pendingDelete;
    closeDialog();
    if (!target) return;
    await api.deleteMatch(target.id).catch(() => undefined);
    await refresh();
  };
  const closeDialog = () => {
    const dialog = dialogRef.current;
    if (dialog?.open && typeof dialog.close === 'function') dialog.close();
    else setPendingDelete(null);
  };

  const exportJson = async () => {
    const backup = await api.exportBackup();
    download(
      `taplens-backup-${backup.exportedAt.slice(0, 10)}.json`,
      'application/json',
      JSON.stringify(backup, null, 2),
    );
  };
  const exportCsv = () =>
    download(
      `taplens-history-${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv',
      matchesToCsv(filtered, deckName),
    );
  const importJson = async (file: File | undefined) => {
    if (!file) return;
    const result = await api
      .importBackup(await file.text())
      .catch((): BackupImportResult => ({ ok: false, reason: 'storage' }));
    if (fileRef.current) fileRef.current.value = '';
    if (result.ok) {
      setNotice({
        tone: 'ok',
        text: interpolate(s.importDone, {
          matches: String(result.matches),
          decks: String(result.decks),
          skipped: String(result.skipped),
        }),
      });
      await refresh();
    } else
      setNotice({ tone: 'error', text: result.reason === 'storage' ? s.importStorageError : s.importError });
  };

  const control =
    'min-h-11 cursor-pointer rounded-xl border border-white/10 bg-ink-800 px-2 text-sm text-ink-50';
  const button =
    'min-h-11 cursor-pointer rounded-full border border-white/10 px-4 text-sm text-ink-100 transition hover:bg-white/5';

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <header className="flex flex-wrap items-center gap-3">
        <LensIcon className="size-7 text-lens-400" />
        <h1 className="flex-1 font-display text-2xl font-semibold tracking-tight text-ink-50">{s.heading}</h1>
        <p className="text-xs text-ink-300">{s.localOnly}</p>
      </header>

      {load.status === 'error' && (
        <div
          role="alert"
          className="space-y-2 rounded-2xl border border-warn-400/25 bg-warn-400/10 p-4 text-sm"
        >
          <p>{s.loadError}</p>
          <button type="button" className={button} onClick={() => void refresh()}>
            {s.retry}
          </button>
        </div>
      )}

      {load.status === 'ready' && all.length === 0 && (
        <p className="rounded-2xl border border-dashed border-white/10 p-6 text-ink-300">{s.empty}</p>
      )}

      {load.status === 'ready' && all.length > 0 && (
        <>
          <fieldset className="flex flex-wrap items-end gap-3">
            <legend className="sr-only">{s.filters}</legend>
            <label className="grid gap-1 text-xs text-ink-300" htmlFor={ids.deck}>
              {s.filterDeck}
              <select
                id={ids.deck}
                className={control}
                value={filter.deckId ?? '*'}
                onChange={(e) => setOne('deckId', e.target.value)}
              >
                <option value="*">{s.all}</option>
                <option value="">{s.noDeck}</option>
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs text-ink-300" htmlFor={ids.format}>
              {s.filterFormat}
              <select
                id={ids.format}
                className={control}
                value={filter.format ?? '*'}
                onChange={(e) => setOne('format', e.target.value)}
              >
                <option value="*">{s.all}</option>
                {FormatSchema.options.map((f) => (
                  <option key={f} value={f}>
                    {formatLabel(f)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs text-ink-300" htmlFor={ids.result}>
              {s.filterResult}
              <select
                id={ids.result}
                className={control}
                value={filter.result ?? '*'}
                onChange={(e) => setOne('result', e.target.value)}
              >
                <option value="*">{s.all}</option>
                {RESULTS.map((r) => (
                  <option key={r} value={r}>
                    {resultLabel(r)}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>

          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              [s.statMatches, String(filtered.length)],
              [s.statWinRate, percent(summary.matches.winRate)],
              [s.statPlay, percent(summary.onThePlay.winRate)],
              [s.statDraw, percent(summary.onTheDraw.winRate)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-2xl bg-ink-900 p-4">
                <dt className="text-xs tracking-wide text-ink-300 uppercase">{label}</dt>
                <dd className="mt-1 font-mono text-2xl tabular-nums text-ink-50">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="grid gap-4 lg:grid-cols-3">
            <WinRateBars
              title={s.byDeck}
              strings={s}
              percent={percent}
              rows={rows(summary.byDeck, (k) => (k === 'unassigned' ? s.noDeck : (deckName.get(k) ?? k)))}
            />
            <WinRateBars
              title={s.byFormat}
              strings={s}
              percent={percent}
              rows={rows(summary.byFormat, formatLabel)}
            />
            <WinRateBars
              title={s.byArchetype}
              strings={s}
              percent={percent}
              rows={rows(summary.byOpponentArchetype, (k) =>
                k === 'unassigned' ? s.unknownArchetype : (archetypes.find((a) => a.id === k)?.name ?? k),
              )}
            />
          </div>

          <DecksPanel
            strings={s}
            decks={decks}
            matches={all}
            percent={percent}
            api={api}
            onChanged={refresh}
          />

          <section aria-labelledby={ids.history} className="space-y-3">
            <h2 id={ids.history} className="font-display text-lg font-semibold text-ink-50">
              {s.history}
            </h2>
            {filtered.length === 0 ? (
              <p className="text-sm text-ink-300">{s.emptyFiltered}</p>
            ) : (
              <div className="overflow-x-auto rounded-2xl bg-ink-900">
                <table className="w-full min-w-[40rem] text-left text-sm">
                  <thead className="text-xs text-ink-300">
                    <tr>
                      {[
                        s.colDate,
                        s.colDeck,
                        s.colFormat,
                        s.colResult,
                        s.colGames,
                        s.colStart,
                        s.colActions,
                      ].map((h) => (
                        <th key={h} scope="col" className="px-3 py-2 font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.slice(0, limit).map((m) => {
                      const score = gameScore(m);
                      const first = m.games[0];
                      const detailsId = `details-${m.id}`;
                      return [
                        <tr key={m.id} className="border-t border-white/5 text-ink-100">
                          <td className="px-3 py-2 whitespace-nowrap">
                            {date.format(new Date(m.startedAt))}
                          </td>
                          <td className="px-3 py-2">{m.deckId ? (deckName.get(m.deckId) ?? '—') : '—'}</td>
                          <td className="px-3 py-2">{formatLabel(m.format)}</td>
                          <td className="px-3 py-2">{resultLabel(m.result)}</td>
                          <td className="px-3 py-2 font-mono tabular-nums">
                            {score.won}–{score.lost}
                          </td>
                          <td className="px-3 py-2">
                            {first ? (first.onThePlay ? s.onThePlay : s.onTheDraw) : '—'}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <button
                              type="button"
                              aria-expanded={open === m.id}
                              aria-controls={detailsId}
                              className="min-h-11 cursor-pointer rounded-full px-3 text-ink-200 hover:bg-white/5"
                              onClick={() => setOpen(open === m.id ? null : m.id)}
                            >
                              {s.details}
                            </button>
                            <button
                              type="button"
                              aria-haspopup="dialog"
                              className="min-h-11 cursor-pointer rounded-full px-3 text-ink-200 hover:bg-white/5"
                              onClick={() => setPendingDelete(m)}
                            >
                              {s.delete}
                            </button>
                          </td>
                        </tr>,
                        open === m.id && (
                          <tr key={`${m.id}-details`} id={detailsId} className="bg-ink-950/40">
                            <td colSpan={7} className="space-y-3 px-3 py-3">
                              <div className="flex flex-wrap items-end gap-3">
                                <label className="grid gap-1 text-xs text-ink-300">
                                  {s.matchFormat}
                                  <select
                                    className={control}
                                    value={m.format}
                                    onChange={(e) =>
                                      void correct(
                                        api.setMatchFormat({ id: m.id, format: e.target.value as Format }),
                                      )
                                    }
                                  >
                                    {FormatSchema.options.map((f) => (
                                      <option key={f} value={f}>
                                        {formatLabel(f)}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                <label className="grid gap-1 text-xs text-ink-300">
                                  {s.matchDeck}
                                  <select
                                    className={control}
                                    value={m.deckId ?? ''}
                                    onChange={(e) =>
                                      void correct(api.setMatchDeck({ id: m.id, deckId: e.target.value }))
                                    }
                                  >
                                    <option value="">{s.noDeck}</option>
                                    {decks.map((d) => (
                                      <option key={d.id} value={d.id}>
                                        {d.name}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                {m.formatSource && (
                                  <p className="pb-3 text-xs text-ink-300">
                                    {interpolate(s.detectedFrom, { source: sourceLabel[m.formatSource] })}
                                  </p>
                                )}
                              </div>
                              <ol className="space-y-2">
                                {m.games.map((g) => (
                                  <li key={g.number} className="text-sm text-ink-200">
                                    <span className="font-medium text-ink-50">
                                      {interpolate(s.game, { n: String(g.number) })}
                                    </span>{' '}
                                    · {g.onThePlay ? s.onThePlay : s.onTheDraw} · {resultLabel(g.result)} —{' '}
                                    {s.opponentCards}:{' '}
                                    {g.opponentCardsSeen.length > 0 ? g.opponentCardsSeen.join(', ') : s.none}
                                    {g.ownCardsSeen && g.ownCardsSeen.length > 0 && (
                                      <>
                                        {' '}
                                        — {s.yourCards}:{' '}
                                        {g.ownCardsSeen.map((e) => `${e.count} ${e.name}`).join(', ')}
                                      </>
                                    )}
                                  </li>
                                ))}
                              </ol>
                            </td>
                          </tr>
                        ),
                      ];
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {filtered.length > limit && (
              <button type="button" className={button} onClick={() => setLimit(limit + PAGE)}>
                {s.showMore}
              </button>
            )}
          </section>
        </>
      )}

      {load.status === 'ready' && (
        <GuidesPanel
          strings={s}
          decks={decks}
          archetypes={archetypes}
          api={api}
          formatDate={(d) => new Intl.DateTimeFormat(tag, { dateStyle: 'long' }).format(d)}
        />
      )}

      <section aria-labelledby={`${ids.history}-data`} className="space-y-3 rounded-2xl bg-ink-900 p-4">
        <h2 id={`${ids.history}-data`} className="font-display text-base font-semibold text-ink-50">
          {s.data}
        </h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => void exportJson()}>
            {s.exportJson}
          </button>
          <button type="button" className={button} disabled={filtered.length === 0} onClick={exportCsv}>
            {s.exportCsv}
          </button>
          <label
            className={`${button} inline-flex items-center focus-within:outline-2 focus-within:outline-lens-400`}
          >
            {s.importJson}
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(e) => void importJson(e.target.files?.[0])}
            />
          </label>
        </div>
        {notice && (
          <p
            role={notice.tone === 'ok' ? 'status' : 'alert'}
            className={notice.tone === 'ok' ? 'text-sm text-lens-300' : 'text-sm text-ink-100'}
          >
            {notice.text}
          </p>
        )}
      </section>

      {pendingDelete && (
        <dialog
          ref={dialogRef}
          aria-labelledby={ids.dialog}
          onClose={() => setPendingDelete(null)}
          className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-white/10 bg-ink-950 p-5 text-ink-100 shadow-float backdrop:bg-ink-950/70"
        >
          <h2 id={ids.dialog} className="font-display text-base font-semibold">
            {s.deleteTitle}
          </h2>
          <p className="mt-2 text-sm text-ink-300">{s.deleteBody}</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={button} onClick={closeDialog}>
              {s.cancel}
            </button>
            <button
              type="button"
              className="min-h-11 cursor-pointer rounded-full bg-flare-400 px-4 text-sm font-semibold text-ink-950 hover:bg-flare-300"
              onClick={() => void confirmDelete()}
            >
              {s.confirmDelete}
            </button>
          </div>
        </dialog>
      )}
    </main>
  );
};
