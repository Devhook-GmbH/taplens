import {
  type Deck,
  type Format,
  FormatSchema,
  gameScore,
  headToHead,
  MAX_MATCH_NOTE_LENGTH,
  type Match,
} from '@taplens/shared';
import { interpolate, type Locale, plural } from '@taplens/shared/i18n';
import { useEffect, useId, useRef, useState } from 'react';
import { Select } from '../../components/Select';
import type { ExtensionMessages } from '../../locales';
import { formatLabel, resultLabel } from './FilterBar';

type Strings = ExtensionMessages['dashboard'];
const PAGE = 50;
const button =
  'min-h-11 cursor-pointer rounded-full border border-ink-50/12 px-4 text-sm text-ink-100 transition hover:bg-ink-50/5 focus-visible:outline-2 focus-visible:outline-lens-400';
const rowButton =
  'min-h-11 cursor-pointer rounded-full px-3 text-ink-200 hover:bg-ink-50/5 focus-visible:outline-2 focus-visible:outline-lens-400';

export interface MatchesApi {
  /** The player corrects what TapLens detected (ADR-0019). */
  setMatchFormat(input: { id: string; format: Format }): Promise<void>;
  setMatchDeck(input: { id: string; deckId: string }): Promise<void>;
  deleteMatch(id: string): Promise<void>;
  /** The player's short note on a match; empty text removes it. */
  setMatchNote(input: { id: string; note: string }): Promise<void>;
  /** Files matches without a deck under one, in one go (ADR-0062); answers how many. */
  assignDeck?(input: { ids: string[]; deckId: string }): Promise<number>;
}

const noteButtonId = (matchId: string) => `note-${matchId}`;

/** Inline note editor: Enter saves, Esc cancels; focus returns to the row's note button either way. */
const NoteEditor = ({
  s,
  match,
  onSave,
  onDone,
}: {
  s: Strings;
  match: Match;
  onSave: (note: string) => Promise<void>;
  onDone: () => void;
}) => {
  const id = useId();
  const [draft, setDraft] = useState(match.note ?? '');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.focus(), []);
  const finish = () => {
    onDone();
    // After the row re-renders without the editor.
    setTimeout(() => document.getElementById(noteButtonId(match.id))?.focus(), 0);
  };
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave(draft).then(finish);
      }}
    >
      <label htmlFor={id} className="grid min-w-0 flex-1 gap-1 text-xs text-ink-300">
        {s.noteLabel}
        <input
          id={id}
          ref={inputRef}
          value={draft}
          maxLength={MAX_MATCH_NOTE_LENGTH}
          placeholder={s.notePlaceholder}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            finish();
          }}
          className="min-h-11 w-full rounded-xl border border-ink-50/12 bg-ink-900 px-3 text-sm text-ink-50"
        />
      </label>
      <button type="submit" className={button}>
        {s.save}
      </button>
      <button type="button" className={button} onClick={finish}>
        {s.cancel}
      </button>
    </form>
  );
};

/** Match history: one row per match, details and corrections on demand, delete after confirming. */
export const MatchesView = ({
  s,
  locale,
  matches,
  history,
  decks,
  api,
  onChanged,
  date,
}: {
  s: Strings;
  locale: Locale;
  /** Already filtered. */
  matches: readonly Match[];
  /** The whole history (unfiltered): records against an opponent count every match (ADR-0063). */
  history?: readonly Match[];
  decks: readonly Deck[];
  api: MatchesApi;
  onChanged: () => Promise<void>;
  date: Intl.DateTimeFormat;
}) => {
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [noting, setNoting] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Match | null>(null);
  const [assignTo, setAssignTo] = useState('');
  // Every match listed has no deck (the "No deck" filter): offer to file them all at once.
  const unassigned = matches.length > 0 && matches.every((m) => !m.deckId) ? matches : [];
  const dialogRef = useRef<HTMLDialogElement>(null);
  const ids = { history: useId(), dialog: useId() };
  const deckName = new Map(decks.map((d) => [d.id, d.name]));
  const sourceLabel: Record<NonNullable<Match['formatSource']>, string> = {
    protocol: s.sourceProtocol,
    'deck-size': s.sourceDeckSize,
    legality: s.sourceLegality,
    archetype: s.sourceArchetype,
    deck: s.sourceDeck,
    user: s.sourceUser,
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: new filters (a new list) start from the first page.
  useEffect(() => setLimit(PAGE), [matches]);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!pendingDelete || !dialog || dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, [pendingDelete]);

  const correct = async (change: Promise<void>) => {
    await change.catch(() => undefined);
    await onChanged();
  };
  const closeDialog = () => {
    const dialog = dialogRef.current;
    if (dialog?.open && typeof dialog.close === 'function') dialog.close();
    else setPendingDelete(null);
  };
  const assign = async () => {
    if (!assignTo || !api.assignDeck) return;
    await api.assignDeck({ ids: unassigned.map((m) => m.id), deckId: assignTo }).catch(() => 0);
    setAssignTo('');
    await onChanged();
  };
  const confirmDelete = async () => {
    const target = pendingDelete;
    closeDialog();
    if (!target) return;
    await api.deleteMatch(target.id).catch(() => undefined);
    await onChanged();
  };

  return (
    <section aria-labelledby={ids.history} className="space-y-3">
      <h2 id={ids.history} className="font-display text-lg font-semibold text-ink-50">
        {s.history}
      </h2>
      {api.assignDeck && unassigned.length > 0 && decks.length > 0 && (
        <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-ink-50/8 bg-ink-900 p-3">
          <p className="text-sm text-ink-100">
            {plural(locale, unassigned.length, { one: s.assignTitleOne, other: s.assignTitle })}
          </p>
          <Select
            label={s.assignTo}
            value={assignTo}
            options={[{ value: '', label: '—' }, ...decks.map((d) => ({ value: d.id, label: d.name }))]}
            onChange={setAssignTo}
            className="w-56"
          />
          <button type="button" className={button} disabled={!assignTo} onClick={() => void assign()}>
            {s.assignAction}
          </button>
        </div>
      )}
      {matches.length === 0 ? (
        <p className="text-sm text-ink-300">{s.emptyFiltered}</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-ink-50/8 bg-ink-900">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="text-xs text-ink-300">
              <tr>
                {[s.colDate, s.colDeck, s.colFormat, s.colResult, s.colGames, s.colStart, s.colActions].map(
                  (h) => (
                    <th key={h} scope="col" className="px-3 py-2.5 font-medium">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {matches.slice(0, limit).map((m) => {
                const score = gameScore(m);
                const first = m.games[0];
                const detailsId = `details-${m.id}`;
                return [
                  <tr key={m.id} className="border-t border-ink-50/6 text-ink-100">
                    <td className="px-3 py-2 whitespace-nowrap">{date.format(new Date(m.startedAt))}</td>
                    <td className="px-3 py-2">
                      {m.deckId ? (deckName.get(m.deckId) ?? '—') : '—'}
                      {m.note && noting !== m.id && (
                        <p className="mt-0.5 max-w-xs text-xs break-words text-ink-300">“{m.note}”</p>
                      )}
                    </td>
                    <td className="px-3 py-2">{formatLabel(m.format)}</td>
                    <td className="px-3 py-2">
                      <span
                        className={
                          m.result === 'win'
                            ? 'text-lens-300'
                            : m.result === 'loss'
                              ? 'text-flare-300'
                              : undefined
                        }
                      >
                        {resultLabel(s, m.result)}
                      </span>
                      {m.vsBot && <p className="mt-0.5 text-xs whitespace-nowrap text-ink-300">{s.vsBot}</p>}
                      {m.origin === 'history' && (
                        <p className="mt-0.5 text-xs whitespace-nowrap text-ink-300">
                          {s.importedFromHistory}
                        </p>
                      )}
                    </td>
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
                        className={rowButton}
                        onClick={() => setOpen(open === m.id ? null : m.id)}
                      >
                        {s.details}
                      </button>
                      <button
                        id={noteButtonId(m.id)}
                        type="button"
                        aria-expanded={noting === m.id}
                        className={rowButton}
                        onClick={() => setNoting(noting === m.id ? null : m.id)}
                      >
                        {s.note}
                      </button>
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        className={rowButton}
                        onClick={() => setPendingDelete(m)}
                      >
                        {s.delete}
                      </button>
                    </td>
                  </tr>,
                  noting === m.id && (
                    <tr key={`${m.id}-note`} className="bg-ink-850">
                      <td colSpan={7} className="px-3 py-3">
                        <NoteEditor
                          s={s}
                          match={m}
                          onSave={(note) => correct(api.setMatchNote({ id: m.id, note }))}
                          onDone={() => setNoting(null)}
                        />
                      </td>
                    </tr>
                  ),
                  open === m.id && (
                    <tr key={`${m.id}-details`} id={detailsId} className="bg-ink-850">
                      <td colSpan={7} className="space-y-3 px-3 py-3">
                        {(() => {
                          const met = m.opponentKey
                            ? headToHead(history ?? matches, m.opponentKey, m.id)
                            : null;
                          if (!met) return null;
                          const record =
                            met.draws > 0
                              ? `${met.wins}–${met.losses}–${met.draws}`
                              : `${met.wins}–${met.losses}`;
                          return (
                            <p className="text-sm text-ink-200">{interpolate(s.rivalryRecord, { record })}</p>
                          );
                        })()}
                        <div className="flex flex-wrap items-end gap-3">
                          <Select
                            label={s.matchFormat}
                            className="w-48"
                            value={m.format}
                            options={FormatSchema.options.map((f) => ({ value: f, label: formatLabel(f) }))}
                            onChange={(format) => void correct(api.setMatchFormat({ id: m.id, format }))}
                          />
                          <Select
                            label={s.matchDeck}
                            className="w-56"
                            value={m.deckId ?? ''}
                            options={[
                              { value: '', label: s.noDeck },
                              ...decks.map((d) => ({ value: d.id, label: d.name })),
                            ]}
                            onChange={(deckId) => void correct(api.setMatchDeck({ id: m.id, deckId }))}
                          />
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
                              · {g.onThePlay ? s.onThePlay : s.onTheDraw} · {resultLabel(s, g.result)} —{' '}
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
      {matches.length > limit && (
        <button type="button" className={button} onClick={() => setLimit(limit + PAGE)}>
          {s.showMore}
        </button>
      )}

      {pendingDelete && (
        <dialog
          ref={dialogRef}
          aria-labelledby={ids.dialog}
          onClose={() => setPendingDelete(null)}
          className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-ink-50/12 bg-ink-950 p-5 text-ink-100 shadow-float backdrop:bg-ink-950/70"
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
              className="min-h-11 cursor-pointer rounded-full bg-flare-400 px-4 text-sm font-semibold text-ink-950 hover:bg-flare-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flare-400"
              onClick={() => void confirmDelete()}
            >
              {s.confirmDelete}
            </button>
          </div>
        </dialog>
      )}
    </section>
  );
};
