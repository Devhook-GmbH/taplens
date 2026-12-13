import { type Archetype, type Deck, deckSize, type PlanWarning, type SideboardGuide } from '@taplens/shared';
import { interpolate } from '@taplens/shared/i18n';
import type { PdfBlock } from '@taplens/shared/pdf';
import { useCallback, useEffect, useId, useState } from 'react';
import type { GuideInput, GuideSaveResult } from '../../lib/decks/guide-service';
import type { ExtensionMessages } from '../../locales';

type Strings = ExtensionMessages['dashboard'];

export interface GuidesApi {
  listGuides(deckId: string): Promise<SideboardGuide[]>;
  saveGuide(input: GuideInput): Promise<GuideSaveResult>;
  deleteGuide(id: string): Promise<void>;
}

/** The PDF writer is loaded only when a PDF is requested (separate chunk). */
export type PdfLoader = () => Promise<{
  buildTextPdf: (blocks: readonly PdfBlock[], title?: string) => Uint8Array;
}>;
const loadPdfWriter: PdfLoader = () => import('@taplens/shared/pdf');

const toText = (entries: readonly { name: string; count: number }[]) =>
  entries.map((e) => `${e.count} ${e.name}`).join('\n');

/** Deck sheet for a tournament: main deck, sideboard, then one plan per matchup. */
export const deckSheet = (
  deck: Deck,
  guides: readonly SideboardGuide[],
  archetypeName: (id: string) => string,
  s: Strings,
  date: string,
): PdfBlock[] => [
  { kind: 'title', text: deck.name },
  { kind: 'text', text: deck.format.charAt(0).toUpperCase() + deck.format.slice(1) },
  { kind: 'gap' },
  { kind: 'heading', text: interpolate(s.pdfMain, { n: String(deckSize(deck.mainboard)) }) },
  ...deck.mainboard.map((e) => ({ kind: 'text' as const, text: `${e.count} ${e.name}` })),
  { kind: 'gap' },
  { kind: 'heading', text: interpolate(s.pdfSide, { n: String(deckSize(deck.sideboard)) }) },
  ...deck.sideboard.map((e) => ({ kind: 'text' as const, text: `${e.count} ${e.name}` })),
  ...guides.flatMap((g): PdfBlock[] => [
    { kind: 'gap' },
    { kind: 'heading', text: interpolate(s.pdfGuide, { archetype: archetypeName(g.opponentArchetypeId) }) },
    ...g.plan.in.map((e) => ({ kind: 'text' as const, text: `+${e.count} ${e.name}` })),
    ...g.plan.out.map((e) => ({ kind: 'text' as const, text: `-${e.count} ${e.name}` })),
    ...(g.notes ? [{ kind: 'text' as const, text: g.notes }] : []),
  ]),
  { kind: 'gap' },
  { kind: 'text', text: interpolate(s.pdfGenerated, { date }) },
];

export const GuidesPanel = ({
  strings: s,
  decks,
  archetypes,
  api,
  formatDate,
  loadPdf = loadPdfWriter,
}: {
  strings: Strings;
  decks: readonly Deck[];
  archetypes: readonly Archetype[];
  api: GuidesApi;
  formatDate: (date: Date) => string;
  loadPdf?: PdfLoader;
}) => {
  const ids = {
    heading: useId(),
    deck: useId(),
    arch: useId(),
    inList: useId(),
    outList: useId(),
    notes: useId(),
    hint: useId(),
  };
  const [deckId, setDeckId] = useState(decks[0]?.id ?? '');
  const [archetypeId, setArchetypeId] = useState(archetypes[0]?.id ?? '');
  const [inText, setInText] = useState('');
  const [outText, setOutText] = useState('');
  const [notes, setNotes] = useState('');
  const [guides, setGuides] = useState<SideboardGuide[]>([]);
  const [result, setResult] = useState<GuideSaveResult | null>(null);
  const deck = decks.find((d) => d.id === deckId);
  const name = (id: string) => archetypes.find((a) => a.id === id)?.name ?? id;

  const refresh = useCallback(async () => {
    if (!deckId) return setGuides([]);
    setGuides(await api.listGuides(deckId).catch(() => []));
  }, [api, deckId]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (!deckId && decks[0]) setDeckId(decks[0].id);
  }, [decks, deckId]);

  const edit = (g: SideboardGuide) => {
    setArchetypeId(g.opponentArchetypeId);
    setInText(toText(g.plan.in));
    setOutText(toText(g.plan.out));
    setNotes(g.notes);
    setResult(null);
  };

  const save = async () => {
    const outcome = await api
      .saveGuide({ deckId, opponentArchetypeId: archetypeId, inText, outText, notes })
      .catch((): GuideSaveResult => ({ ok: false, reason: 'invalid', problems: [] }));
    setResult(outcome);
    if (outcome.ok) await refresh();
  };

  const remove = async (g: SideboardGuide) => {
    await api.deleteGuide(g.id).catch(() => undefined);
    await refresh();
  };

  const downloadPdf = async () => {
    if (!deck) return;
    const { buildTextPdf } = await loadPdf();
    const bytes = buildTextPdf(deckSheet(deck, guides, name, s, formatDate(new Date())), deck.name);
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${deck.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'deck'}.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const warning = (w: PlanWarning) =>
    w.kind === 'unbalanced'
      ? interpolate(s.warnUnbalanced, { incoming: String(w.incoming), outgoing: String(w.outgoing) })
      : interpolate(w.kind === 'not-in-sideboard' ? s.warnNotInSideboard : s.warnNotInMainboard, {
          card: w.card,
          wanted: String(w.wanted),
          available: String(w.available),
        });

  const field = 'w-full rounded-xl border border-white/10 bg-ink-800 p-2 text-sm text-ink-50';
  const button =
    'min-h-11 cursor-pointer rounded-full border border-white/10 px-4 text-sm text-ink-100 transition hover:bg-white/5';

  return (
    <section aria-labelledby={ids.heading} className="space-y-3 rounded-2xl bg-ink-900 p-4">
      <h2 id={ids.heading} className="font-display text-base font-semibold text-ink-50">
        {s.guides}
      </h2>
      <p className="text-xs text-ink-300">{s.guidesHint}</p>
      {decks.length === 0 ? (
        <p className="text-sm text-ink-300">{s.guideNoDeck}</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-xs text-ink-300" htmlFor={ids.deck}>
              {s.filterDeck}
              <select
                id={ids.deck}
                className={`${field} min-h-11 cursor-pointer`}
                value={deckId}
                onChange={(e) => setDeckId(e.target.value)}
              >
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs text-ink-300" htmlFor={ids.arch}>
              {s.guideArchetype}
              <select
                id={ids.arch}
                className={`${field} min-h-11 cursor-pointer`}
                value={archetypeId}
                onChange={(e) => setArchetypeId(e.target.value)}
              >
                {archetypes.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · {a.format.charAt(0).toUpperCase() + a.format.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs text-ink-300" htmlFor={ids.inList}>
              {s.guideIn}
              <textarea
                id={ids.inList}
                aria-describedby={ids.hint}
                rows={4}
                className={`${field} font-mono text-xs`}
                value={inText}
                onChange={(e) => setInText(e.target.value)}
              />
            </label>
            <label className="grid gap-1 text-xs text-ink-300" htmlFor={ids.outList}>
              {s.guideOut}
              <textarea
                id={ids.outList}
                aria-describedby={ids.hint}
                rows={4}
                className={`${field} font-mono text-xs`}
                value={outText}
                onChange={(e) => setOutText(e.target.value)}
              />
            </label>
          </div>
          <p id={ids.hint} className="text-[0.6875rem] text-ink-300">
            {s.guideListHint}
          </p>
          <label className="grid gap-1 text-xs text-ink-300" htmlFor={ids.notes}>
            {s.guideNotes}
            <textarea
              id={ids.notes}
              rows={2}
              maxLength={1000}
              className={field}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="min-h-11 cursor-pointer rounded-full bg-lens-400 px-4 text-sm font-semibold text-ink-950 hover:bg-lens-300"
              onClick={() => void save()}
            >
              {s.guideSave}
            </button>
            <button type="button" className={button} onClick={() => void downloadPdf()}>
              {s.downloadPdf}
            </button>
          </div>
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
            <div role="alert" className="rounded-xl bg-warn-400/10 p-2 text-xs text-ink-100">
              <p>{result.reason === 'no-deck' ? s.guideNoDeck : s.guideProblems}</p>
              {result.problems.length > 0 && (
                <ul className="mt-1 list-disc pl-4">
                  {result.problems.slice(0, 8).map((p) => (
                    <li
                      key={p.line}
                    >{`${result.side === 'out' ? s.guideOut : s.guideIn} · ${p.line}: ${p.text}`}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {guides.length === 0 ? (
            <p className="text-sm text-ink-300">{s.guideEmpty}</p>
          ) : (
            <ul className="divide-y divide-white/5">
              {guides.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="text-ink-100">
                    {name(g.opponentArchetypeId)}{' '}
                    <span className="font-mono text-xs text-ink-300">
                      +{g.plan.in.reduce((n, e) => n + e.count, 0)} / −
                      {g.plan.out.reduce((n, e) => n + e.count, 0)}
                    </span>
                  </span>
                  <span className="flex gap-1">
                    <button type="button" className={button} onClick={() => edit(g)}>
                      {interpolate(s.guideEdit, { archetype: name(g.opponentArchetypeId) })}
                    </button>
                    <button type="button" className={button} onClick={() => void remove(g)}>
                      {interpolate(s.guideDelete, { archetype: name(g.opponentArchetypeId) })}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
};
