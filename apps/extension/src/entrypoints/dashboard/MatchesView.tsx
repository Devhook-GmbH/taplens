import { type Deck, type Format, FormatSchema, gameScore, type Match } from '@taplens/shared';
import { interpolate } from '@taplens/shared/i18n';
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
}

/** Match history: one row per match, details and corrections on demand, delete after confirming. */
export const MatchesView = ({
  s,
  matches,
  decks,
  api,
  onChanged,
  date,
}: {
  s: Strings;
  /** Already filtered. */
  matches: readonly Match[];
  decks: readonly Deck[];
  api: MatchesApi;
  onChanged: () => Promise<void>;
  date: Intl.DateTimeFormat;
}) => {
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Match | null>(null);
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
                    <td className="px-3 py-2">{m.deckId ? (deckName.get(m.deckId) ?? '—') : '—'}</td>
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
                        type="button"
                        aria-haspopup="dialog"
                        className={rowButton}
                        onClick={() => setPendingDelete(m)}
                      >
                        {s.delete}
                      </button>
                    </td>
                  </tr>,
                  open === m.id && (
                    <tr key={`${m.id}-details`} id={detailsId} className="bg-ink-850">
                      <td colSpan={7} className="space-y-3 px-3 py-3">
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
