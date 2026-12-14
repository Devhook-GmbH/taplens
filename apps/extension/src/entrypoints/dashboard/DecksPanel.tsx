import {
  type CardEntry,
  type Deck,
  deckRevisionStats,
  FORMATS,
  type Format,
  formatDisplayName,
  type Match,
  parseDecklist,
  type RevisionStats,
  summarizePerformance,
} from '@taplens/shared';
import { interpolate } from '@taplens/shared/i18n';
import { useId, useState } from 'react';
import type { ExtensionMessages } from '../../locales';

type Strings = ExtensionMessages['dashboard'];

/** Deck operations the panel needs (typed background messages in production). */
export interface DecksApi {
  renameDeck(input: { id: string; name: string }): Promise<void>;
  setRevisionRemoved(input: { deckId: string; revisionId: string; removed: CardEntry[] }): Promise<void>;
}

const control = 'min-h-11 rounded-xl border border-ink-50/10 bg-ink-800 px-2 text-sm text-ink-50';
const button =
  'min-h-11 cursor-pointer rounded-full border border-ink-50/10 px-4 text-sm text-ink-100 transition hover:bg-ink-50/5';

export interface DeckGroup {
  readonly format: Format;
  /** Folders in alphabetical order, decks without a folder (null) last; one null group if none. */
  readonly folders: ReadonlyArray<{ readonly folder: string | null; readonly decks: readonly Deck[] }>;
}

/**
 * Decks by format (picker order), then by folder as the player organised them on the game client
 * (ADR-0022). Order inside a folder is kept (most recently updated first).
 */
export const groupDecks = (decks: readonly Deck[]): DeckGroup[] =>
  FORMATS.flatMap((format) => {
    const inFormat = decks.filter((d) => d.format === format);
    if (inFormat.length === 0) return [];
    const names = [...new Set(inFormat.flatMap((d) => (d.folder ? [d.folder] : [])))].sort((a, b) =>
      a.localeCompare(b),
    );
    const folders = [
      ...names.map((folder) => ({ folder, decks: inFormat.filter((d) => d.folder === folder) })),
      { folder: null, decks: inFormat.filter((d) => !d.folder) },
    ].filter((group) => group.decks.length > 0);
    return [{ format, folders }];
  });

/** "+2 Play with Fire · −2 Rift Bolt": the card diff of a revision. */
export const diffLabel = (revision: Pick<RevisionStats, 'added' | 'removed'>): string =>
  [
    ...revision.added.map((e) => `+${e.count} ${e.name}`),
    ...revision.removed.map((e) => `−${e.count} ${e.name}`),
  ].join(' · ');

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

const DeckCard = ({
  strings: s,
  deck,
  matches,
  percent,
  api,
  onChanged,
}: {
  strings: Strings;
  deck: Deck;
  matches: readonly Match[];
  percent: (rate: number | null) => string;
  api: DecksApi;
  onChanged: () => Promise<void>;
}) => {
  const nameId = useId();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(deck.name);
  const rows = deckRevisionStats(deck, matches);
  const total = summarizePerformance(matches.filter((m) => m.deckId === deck.id)).matches;
  const played = total.wins + total.losses + total.draws;
  const signed = (delta: number | null) =>
    delta === null ? '—' : `${delta > 0 ? '+' : delta < 0 ? '−' : '±'}${percent(Math.abs(delta))}`;

  const rename = async () => {
    const next = name.trim();
    if (next.length === 0) return;
    await api.renameDeck({ id: deck.id, name: next }).catch(() => undefined);
    setRenaming(false);
    await onChanged();
  };

  return (
    <details className="rounded-2xl bg-ink-950/40 px-4">
      <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2 py-2">
        <span className="font-medium text-ink-50">{deck.name}</span>
        {(deck.origin === 'detected' || deck.origin === 'synced') && (
          <span className="rounded-full bg-lens-400/15 px-2 py-0.5 text-xs text-lens-300">
            {deck.origin === 'detected' ? s.detected : s.synced}
          </span>
        )}
        <span className="text-xs text-ink-300">
          {interpolate(s.deckSummary, { n: String(played), rate: percent(total.winRate) })}
        </span>
      </summary>
      <div className="space-y-3 pb-4">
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
        )}
        {rows.length === 1 ? (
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
                {rows.map((row) => (
                  <tr
                    key={row.revisionId ?? 'base'}
                    className="border-t border-ink-50/5 align-top text-ink-100"
                  >
                    <td className="px-2 py-2">
                      {row.revisionId === null ? s.savedList : diffLabel(row)}
                      {row.revisionId !== null && (
                        <RemovedEditor
                          strings={s}
                          deckId={deck.id}
                          row={{ ...row, revisionId: row.revisionId }}
                          api={api}
                          onSaved={onChanged}
                        />
                      )}
                    </td>
                    <td className="px-2 py-2 font-mono tabular-nums">
                      {row.record.wins + row.record.losses + row.record.draws}
                    </td>
                    <td className="px-2 py-2 font-mono tabular-nums">{percent(row.record.winRate)}</td>
                    <td className="px-2 py-2 font-mono tabular-nums">{signed(row.delta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </details>
  );
};

/**
 * Per-deck and per-revision results (ADR-0019): what swapping one or two cards did to the win rate.
 * Progressive disclosure: one line per deck, details on demand.
 */
export const DecksPanel = ({
  strings: s,
  decks,
  matches,
  percent,
  api,
  onChanged,
}: {
  strings: Strings;
  decks: readonly Deck[];
  matches: readonly Match[];
  percent: (rate: number | null) => string;
  api: DecksApi;
  onChanged: () => Promise<void>;
}) => {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="space-y-3 rounded-2xl bg-ink-900 p-4">
      <h2 id={headingId} className="font-display text-base font-semibold text-ink-50">
        {s.decks}
      </h2>
      <p className="text-sm text-ink-300">{s.decksHint}</p>
      {decks.length === 0 ? (
        <p className="text-sm text-ink-300">{s.noDecks}</p>
      ) : (
        groupDecks(decks).map(({ format, folders }) => (
          <section key={format} aria-label={formatDisplayName(format)} className="space-y-2 pt-2">
            <h3 className="font-display text-sm font-semibold text-ink-100">{formatDisplayName(format)}</h3>
            {folders.map(({ folder, decks: inFolder }) => (
              <div key={folder ?? ''} className="space-y-2">
                {/* Folder labels only when the player uses folders in this format. */}
                {(folder !== null || folders.length > 1) && (
                  <h4 className="text-xs font-medium text-ink-300">{folder ?? s.noFolder}</h4>
                )}
                {inFolder.map((deck) => (
                  <DeckCard
                    key={deck.id}
                    strings={s}
                    deck={deck}
                    matches={matches}
                    percent={percent}
                    api={api}
                    onChanged={onChanged}
                  />
                ))}
              </div>
            ))}
          </section>
        ))
      )}
    </section>
  );
};
