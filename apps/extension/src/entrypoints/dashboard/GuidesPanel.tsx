import {
  type Archetype,
  currentList,
  type Deck,
  type DeckMatchups,
  type Format,
  formatDisplayName,
  type Match,
  type MatchupPlan,
  matchupPlan,
  type PickedCard,
  type PlanWarning,
  pickedEntries,
  pickedTotal,
  pickerFor,
  type SideboardPlan,
  showsLearned,
  stepPick,
} from '@taplens/shared';
import { interpolate } from '@taplens/shared/i18n';
import { isOtherArchetype } from '@taplens/shared/other-archetype';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Select } from '../../components/Select';
import type { GuideInput, GuideSaveResult } from '../../lib/decks/guide-service';
import type { ExtensionMessages } from '../../locales';
import { CardPicker } from './CardPicker';
import { downloadDeckPdf, loadPdfWriter, type PdfLoader } from './deck-pdf';

export type { PdfLoader } from './deck-pdf';

type Strings = ExtensionMessages['dashboard'];

export interface GuidesApi {
  /** The deck's plans per matchup in its format: saved guides and latest recorded swaps. */
  listMatchups(deckId: string): Promise<DeckMatchups>;
  saveGuide(input: GuideInput): Promise<GuideSaveResult>;
  deleteGuide(id: string): Promise<void>;
}

type Matchups = { status: 'loading' } | { status: 'error' } | ({ status: 'ready' } & DeckMatchups);

/** Decks by when they were last played (then by name): the most recent first. */
const byRecency = (decks: readonly Deck[], matches: readonly Match[]): Deck[] => {
  const last = new Map<string, string>();
  for (const m of matches)
    if (m.deckId && m.startedAt > (last.get(m.deckId) ?? '')) last.set(m.deckId, m.startedAt);
  return [...decks].sort(
    (a, b) =>
      (last.get(b.id) ?? b.updatedAt).localeCompare(last.get(a.id) ?? a.updatedAt) ||
      a.name.localeCompare(b.name),
  );
};

/**
 * The Sideboard view (ADR-0036): format first, then a deck of that format, then its matchups, only
 * against archetypes of that format. The table shows every matchup with a saved guide or recorded
 * swaps (the latest real sideboarding, the plan the overlay shows between games); the editor picks
 * cards on the deck itself: in from its sideboard, out of its main deck.
 */
export const GuidesPanel = ({
  strings: s,
  decks,
  matches = [],
  archetypes,
  api,
  formatDate,
  publisher,
  publisherUrl,
  initialDeckId,
  loadPdf = loadPdfWriter,
}: {
  strings: Strings;
  decks: readonly Deck[];
  matches?: readonly Match[];
  archetypes: readonly Archetype[];
  api: GuidesApi;
  formatDate: (date: Date) => string;
  /** The publisher as configured: credited and linked, with its mark, in the PDF footer. */
  publisher: string;
  publisherUrl: string;
  /** The deck to open on (a deck's detail in Decks); its format comes with it. */
  initialDeckId?: string;
  loadPdf?: PdfLoader;
}) => {
  const ids = { heading: useId(), editor: useId(), notes: useId(), balance: useId() };
  const ordered = useMemo(() => byRecency(decks, matches), [decks, matches]);
  const formats = useMemo(() => [...new Set(ordered.map((d) => d.format))], [ordered]);
  const [format, setFormat] = useState<Format | ''>(
    () => decks.find((d) => d.id === initialDeckId)?.format ?? '',
  );
  const [deckId, setDeckId] = useState(initialDeckId ?? '');
  const activeFormat = format && formats.includes(format) ? format : (formats[0] ?? '');
  const inFormat = useMemo(() => ordered.filter((d) => d.format === activeFormat), [ordered, activeFormat]);
  const deck = inFormat.find((d) => d.id === deckId) ?? inFormat[0];

  const [matchups, setMatchups] = useState<Matchups>({ status: 'loading' });
  const [archetypeId, setArchetypeId] = useState('');
  const [inRows, setInRows] = useState<PickedCard[]>([]);
  const [outRows, setOutRows] = useState<PickedCard[]>([]);
  const [notes, setNotes] = useState('');
  const [result, setResult] = useState<GuideSaveResult | null>(null);
  /** The editor holds changes not saved yet: a refresh of the plans never replaces them. */
  const [edited, setEdited] = useState(false);

  const name = useCallback((id: string) => archetypes.find((a) => a.id === id)?.name ?? id, [archetypes]);
  const plans = matchups.status === 'ready' ? matchups.plans : [];
  const planFor = (id: string): MatchupPlan | undefined => plans.find((p) => p.archetypeId === id);

  /** Opponents of this format only: the catalogue's, those faced with the deck, those with a guide. */
  const options = useMemo(() => {
    if (!deck) return [];
    const ready = matchups.status === 'ready' ? matchups : { faced: [], plans: [] };
    const idsInFormat = new Set([
      ...archetypes.filter((a) => deck.format === 'other' || a.format === deck.format).map((a) => a.id),
      ...ready.faced,
      ...ready.plans.map((p) => p.archetypeId),
    ]);
    return [...idsInFormat]
      .filter((id) => !isOtherArchetype(id))
      .map((id) => ({ value: id, label: name(id) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [archetypes, deck, matchups, name]);

  const shownId = deck?.id;
  /** What the editor shows now, read by a refresh that may load the matchup's newer plan. */
  const editor = useRef<{ archetypeId: string; edited: boolean; load?: typeof load }>({
    archetypeId: '',
    edited: false,
  });
  /** `reload`: the matchup in the editor shows its latest plan, unless the player is editing it. */
  const refresh = useCallback(
    async (reload = false) => {
      if (!shownId) return;
      try {
        const next = await api.listMatchups(shownId);
        setMatchups({ status: 'ready', ...next });
        const { archetypeId: id, edited, load: reloadInto } = editor.current;
        if (reload && id && !edited) reloadInto?.(id, next.plans);
      } catch {
        setMatchups({ status: 'error' });
      }
    },
    [api, shownId],
  );
  // A deck's own cards fill the pickers at once: they never depend on its plans loading (a failed
  // load left them empty, "This deck has no sideboard", for a deck that has one).
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the shown deck changes.
  useEffect(() => {
    setMatchups({ status: 'loading' });
    setArchetypeId('');
    setResult(null);
    setInRows(deck ? pickerFor(deck.sideboard, []) : []);
    setOutRows(deck ? pickerFor(currentList(deck), []) : []);
    setNotes('');
    setEdited(false);
    void refresh();
  }, [refresh]);

  // Back from the game tab: sideboarding confirmed meanwhile shows at once (ADR-0037), in the table and,
  // unless the player is editing it, in the editor too (the matchup's latest plan, `showsLearned`).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  /** Loads a matchup into the editor: its saved guide, else its latest recorded swaps, else nothing. */
  const load = useCallback(
    (id: string, from: readonly MatchupPlan[]) => {
      if (!deck) return;
      const found = from.find((p) => p.archetypeId === id);
      const plan: SideboardPlan = (found && matchupPlan(found)) ?? { in: [], out: [] };
      setArchetypeId(id);
      setInRows(pickerFor(deck.sideboard, plan.in));
      setOutRows(pickerFor(currentList(deck), plan.out));
      setNotes(found?.guide?.notes ?? '');
      setEdited(false);
    },
    [deck],
  );
  editor.current = { archetypeId, edited, load };
  // First the most recent matchup with a plan, else the first archetype faced, else the first listed.
  // Plans that could not be loaded still leave the editor usable: the catalogue's archetypes.
  useEffect(() => {
    if (matchups.status === 'loading' || archetypeId) return;
    const ready = matchups.status === 'ready' ? matchups : { faced: [], plans: [] };
    const first = ready.faced.find((id) => ready.plans.some((p) => p.archetypeId === id));
    const start = first ?? ready.plans[0]?.archetypeId ?? ready.faced[0] ?? options[0]?.value;
    if (start) load(start, ready.plans);
  }, [matchups, archetypeId, options, load]);

  const pick = (side: 'in' | 'out') => (card: string, delta: 1 | -1) => {
    setResult(null);
    setEdited(true);
    (side === 'in' ? setInRows : setOutRows)((rows) => stepPick(rows, card, delta));
  };

  const save = async () => {
    if (!deck || !archetypeId) return;
    const plan = { in: pickedEntries(inRows), out: pickedEntries(outRows) };
    const outcome = await api
      .saveGuide({ deckId: deck.id, opponentArchetypeId: archetypeId, plan, notes })
      .catch((): GuideSaveResult => ({ ok: false, reason: 'invalid' }));
    setResult(outcome);
    if (outcome.ok) {
      setEdited(false);
      await refresh();
    }
  };

  const remove = async (p: MatchupPlan) => {
    if (!p.guide) return;
    await api.deleteGuide(p.guide.id).catch(() => undefined);
    setResult(null);
    await refresh();
  };

  const downloadPdf = async () => {
    if (!deck) return;
    await downloadDeckPdf(deck, plans, s, {
      archetypeName: name,
      formatDate,
      publisher,
      publisherUrl,
      loadPdf,
    });
  };

  const warning = (w: PlanWarning) =>
    w.kind === 'unbalanced'
      ? interpolate(s.warnUnbalanced, { incoming: String(w.incoming), outgoing: String(w.outgoing) })
      : interpolate(w.kind === 'not-in-sideboard' ? s.warnNotInSideboard : s.warnNotInMainboard, {
          card: w.card,
          wanted: String(w.wanted),
          available: String(w.available),
        });

  const card = 'space-y-3 rounded-2xl border border-ink-50/8 bg-ink-900 p-4';
  const button =
    'min-h-11 cursor-pointer rounded-full border border-ink-50/10 px-4 text-sm text-ink-100 transition hover:bg-ink-50/5';
  const incoming = pickedTotal(inRows);
  const outgoing = pickedTotal(outRows);
  const current = planFor(archetypeId);
  const prefilled = Boolean(current && showsLearned(current));
  const swaps = (sign: string, entries: readonly { name: string; count: number }[]) =>
    entries.length === 0 ? (
      <span className="text-ink-300">—</span>
    ) : (
      <ul>
        {entries.map((e) => (
          <li key={e.name}>
            <span className="font-mono tabular-nums">
              {sign}
              {e.count}
            </span>{' '}
            {e.name}
          </li>
        ))}
      </ul>
    );

  if (decks.length === 0)
    return (
      <section aria-labelledby={ids.heading} className={card}>
        <h2 id={ids.heading} className="font-display text-base font-semibold text-ink-50">
          {s.guides}
        </h2>
        <p className="text-sm text-ink-300">{s.guideNoDeck}</p>
      </section>
    );

  return (
    <section aria-labelledby={ids.heading} className="space-y-4">
      <div className={card}>
        <h2 id={ids.heading} className="font-display text-base font-semibold text-ink-50">
          {s.guides}
        </h2>
        <p className="text-xs text-ink-300">{s.guidesHint}</p>
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">{s.filterFormat}</legend>
          {formats.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={f === activeFormat}
              className={`min-h-11 cursor-pointer rounded-full border px-4 text-sm transition ${
                f === activeFormat
                  ? 'border-lens-400/50 bg-lens-400/15 font-semibold text-lens-300'
                  : 'border-ink-50/10 text-ink-100 hover:bg-ink-50/5'
              }`}
              onClick={() => {
                setFormat(f);
                setDeckId('');
              }}
            >
              {formatDisplayName(f)}
            </button>
          ))}
        </fieldset>
        <Select
          label={s.filterDeck}
          value={deck?.id ?? ''}
          options={inFormat.map((d) => ({ value: d.id, label: d.name }))}
          onChange={setDeckId}
        />
      </div>

      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-ink-50">{s.planTable}</h3>
          <button type="button" className={button} onClick={() => void downloadPdf()}>
            {s.downloadPdf}
          </button>
        </div>
        {matchups.status === 'error' ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-ink-100">
            <span>{s.planLoadError}</span>
            <button type="button" className={button} onClick={() => void refresh()}>
              {s.retry}
            </button>
          </div>
        ) : matchups.status === 'loading' ? null : plans.length === 0 ? (
          <p className="text-sm text-ink-300">{s.planEmpty}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[28rem] text-left text-sm">
              <caption className="sr-only">{s.planTable}</caption>
              <thead className="text-xs text-ink-300">
                <tr>
                  <th scope="col" className="py-2 pr-2 font-medium">
                    {s.guideArchetype}
                  </th>
                  <th scope="col" className="py-2 pr-2 font-medium">
                    {s.guideIn}
                  </th>
                  <th scope="col" className="py-2 pr-2 font-medium">
                    {s.guideOut}
                  </th>
                  <th scope="col" className="py-2 pr-2 font-medium">
                    {s.planSource}
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    <span className="sr-only">{s.colActions}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-50/5 align-top">
                {[...plans]
                  .sort((a, b) => name(a.archetypeId).localeCompare(name(b.archetypeId)))
                  .map((p) => {
                    const plan = matchupPlan(p) ?? { in: [], out: [] };
                    return (
                      <tr key={p.archetypeId} aria-current={p.archetypeId === archetypeId || undefined}>
                        <th scope="row" className="py-2 pr-2 font-medium text-ink-50">
                          {name(p.archetypeId)}
                        </th>
                        <td className="py-2 pr-2 text-xs text-lens-300">{swaps('+', plan.in)}</td>
                        <td className="py-2 pr-2 text-xs text-ink-200">{swaps('−', plan.out)}</td>
                        <td className="py-2 pr-2">
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-xs ${
                              showsLearned(p) ? 'bg-ink-50/8 text-ink-200' : 'bg-lens-400/15 text-lens-300'
                            }`}
                          >
                            {showsLearned(p) ? s.planLearned : s.planSaved}
                          </span>
                        </td>
                        <td className="py-1">
                          <span className="flex flex-wrap justify-end gap-1">
                            <button
                              type="button"
                              className={button}
                              aria-label={interpolate(s.guideEdit, { archetype: name(p.archetypeId) })}
                              onClick={() => {
                                load(p.archetypeId, plans);
                                setResult(null);
                                document.getElementById(ids.editor)?.focus();
                              }}
                            >
                              {s.edit}
                            </button>
                            {p.guide && (
                              <button
                                type="button"
                                className={button}
                                aria-label={interpolate(s.guideDelete, { archetype: name(p.archetypeId) })}
                                onClick={() => void remove(p)}
                              >
                                {s.delete}
                              </button>
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {deck && (
        <div className={card}>
          <h3 id={ids.editor} tabIndex={-1} className="font-display text-sm font-semibold text-ink-50">
            {s.planEditor}
          </h3>
          <Select
            label={s.guideArchetype}
            value={archetypeId}
            options={options}
            onChange={(id) => {
              load(id, plans);
              setResult(null);
            }}
          />
          {prefilled && (
            <p className="text-xs text-ink-300">
              {interpolate(s.planPrefilled, { archetype: name(archetypeId) })}
            </p>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            <CardPicker
              s={s}
              legend={s.pickIn}
              rows={inRows}
              sign="+"
              empty={s.pickNoSideboard}
              onStep={pick('in')}
            />
            <CardPicker
              s={s}
              legend={s.pickOut}
              rows={outRows}
              sign="−"
              empty={s.pickNoMain}
              onStep={pick('out')}
            />
          </div>
          <p id={ids.balance} aria-live="polite" className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-ink-50/8 px-2 py-0.5 font-mono tabular-nums text-ink-100">
              {interpolate(s.planBalance, { incoming: String(incoming), outgoing: String(outgoing) })}
            </span>
            <span className={incoming === outgoing ? 'text-lens-300' : 'text-warn-400'}>
              {incoming === outgoing
                ? s.planBalanced
                : interpolate(s.warnUnbalanced, { incoming: String(incoming), outgoing: String(outgoing) })}
            </span>
          </p>
          <label className="grid gap-1 text-xs text-ink-300" htmlFor={ids.notes}>
            {s.guideNotes}
            <textarea
              id={ids.notes}
              rows={2}
              maxLength={1000}
              className="w-full rounded-xl border border-ink-50/10 bg-ink-800 p-2 text-sm text-ink-50"
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                setResult(null);
                setEdited(true);
              }}
            />
          </label>
          <button
            type="button"
            disabled={!archetypeId}
            className="min-h-11 cursor-pointer rounded-full bg-lens-400 px-4 text-sm font-semibold text-ink-950 hover:bg-lens-300 disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() => void save()}
          >
            {s.guideSave}
          </button>
          {result?.ok && result.warnings.length === 0 && (
            <p role="status" className="text-sm text-lens-300">
              {s.guideSaved}
            </p>
          )}
          {result?.ok && result.warnings.length > 0 && (
            <div role="status" className="rounded-xl bg-warn-400/10 p-2 text-xs text-ink-100">
              <p>{s.guideWarnings}</p>
              <ul className="mt-1 list-disc pl-4">
                {result.warnings.map((w) => (
                  <li key={`${w.kind}-${'card' in w ? w.card : ''}`}>{warning(w)}</li>
                ))}
              </ul>
            </div>
          )}
          {result && !result.ok && (
            <p role="alert" className="rounded-xl bg-warn-400/10 p-2 text-xs text-ink-100">
              {result.reason === 'no-deck' ? s.guideNoDeck : s.planSaveError}
            </p>
          )}
        </div>
      )}
    </section>
  );
};
