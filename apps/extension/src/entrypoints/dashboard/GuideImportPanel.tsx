import {
  type Archetype,
  type Deck,
  type GuideImportError,
  type GuideImportPreview,
  guideImportPrompt,
  type ImportCard,
  type ImportRowStatus,
  importPlan,
  importStatuses,
  initialTargets,
  MAX_GUIDE_IMPORT_CHARS,
  type Match,
  type MatchupPlan,
  parseGuideImport,
  previewGuideImport,
  type SideboardGuide,
} from '@taplens/shared';
import { interpolate, LOCALE_NAMES, type Locale, plural } from '@taplens/shared/i18n';
import { isOtherArchetype } from '@taplens/shared/other-archetype';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Select } from '../../components/Select';
import type { GuideImportInput, GuideImportResult } from '../../lib/decks/guide-service';
import type { ExtensionMessages } from '../../locales';
import { DeckScope, useDeckScope } from './DeckScope';

type Strings = ExtensionMessages['dashboard'];

export interface GuideImportApi {
  listMatchups(deckId: string): Promise<{ plans: readonly MatchupPlan[] }>;
  importGuides(input: GuideImportInput): Promise<GuideImportResult>;
  /** A new opponent deck name (ADR-0045) for an unlisted opponent; absent = not offered. */
  addCustomArchetype?(input: { name: string; format: string }): Promise<{ id: string } | null>;
}

/** A row's target: an archetype id, '' = none yet, NEW = a new opponent deck name from the guide. */
const NEW = 'new';

type Phase =
  | { kind: 'edit'; error?: GuideImportError }
  | {
      kind: 'preview';
      deckId: string;
      preview: GuideImportPreview;
      targets: string[];
      /** The player's own ticks; null = the status decides (new rows in, replacements out). */
      picked: (boolean | null)[];
      repaired: boolean;
      notice?: string;
      busy?: boolean;
    }
  | { kind: 'done'; saved: number; deck: string };

const STEPS = [
  ['aiStep1', 'aiStep1Hint'],
  ['aiStep2', 'aiStep2Hint'],
  ['aiStep3', 'aiStep3Hint'],
  ['aiStep4', 'aiStep4Hint'],
] as const;

const card = 'space-y-3 rounded-2xl border border-ink-50/8 bg-ink-900 p-4';
const button =
  'min-h-11 cursor-pointer rounded-full border border-ink-50/10 px-4 text-sm text-ink-100 transition hover:bg-ink-50/5';
const primary =
  'min-h-11 cursor-pointer rounded-full bg-lens-400 px-4 text-sm font-semibold text-ink-950 hover:bg-lens-300 disabled:cursor-not-allowed disabled:opacity-50';
const notice = 'rounded-xl bg-warn-400/10 p-2 text-xs text-ink-100';

const importable = (status: ImportRowStatus) => status === 'new' || status === 'replace';

/**
 * AI-assisted guide import (ADR-0066), the Sideboard view's third tab: a stepper says the four steps,
 * the player picks ONE deck, copies a prompt written for it, pastes the assistant's JSON back and
 * confirms a preview, matchup by matchup, before anything is written. No network: the clipboard and
 * a text box are the only way in or out. The pasted text is shown as text only (React escapes it).
 */
export const GuideImportPanel = ({
  s,
  locale,
  decks,
  matches = [],
  archetypes,
  api,
  initialDeckId,
  onImported,
  onOpenGuides,
}: {
  s: Strings;
  locale: Locale;
  decks: readonly Deck[];
  matches?: readonly Match[];
  archetypes: readonly Archetype[];
  api: GuideImportApi;
  initialDeckId?: string;
  /** Guides were saved (and, maybe, new opponent deck names): the page reads them again. */
  onImported: (createdNames: boolean) => void;
  onOpenGuides: () => void;
}) => {
  const ids = { heading: useId(), answer: useId(), prompt: useId(), preview: useId(), done: useId() };
  const scope = useDeckScope(decks, matches, initialDeckId);
  const { deck } = scope;
  const [text, setText] = useState('');
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [phase, setPhase] = useState<Phase>({ kind: 'edit' });
  const [saved, setSaved] = useState<readonly SideboardGuide[]>([]);
  /** Rows with an exact match whose dropdown the player opened with "Change". */
  const [changing, setChanging] = useState<readonly number[]>([]);
  /** The row whose dropdown just replaced its "Change" button: it takes the focus. */
  const focusRow = useRef<number | null>(null);
  const rows = useRef(new Map<number, HTMLDivElement>());
  useEffect(() => {
    if (focusRow.current === null) return;
    rows.current.get(focusRow.current)?.querySelector<HTMLElement>('[role="combobox"]')?.focus();
    focusRow.current = null;
  });

  /** The deck's format only: the catalogue's archetypes and the player's own names. */
  const pool = useMemo(
    () =>
      deck
        ? archetypes.filter(
            (a) => !isOtherArchetype(a.id) && (deck.format === 'other' || a.format === deck.format),
          )
        : [],
    [archetypes, deck],
  );
  const name = (id: string) => archetypes.find((a) => a.id === id)?.name ?? id;
  const prompt = useMemo(
    () => (deck ? guideImportPrompt(deck, pool, LOCALE_NAMES[locale]) : ''),
    [deck, pool, locale],
  );

  // Another deck: nothing of the last one stays (no preview, answer or copy state can cross decks).
  const shownId = deck?.id;
  useEffect(() => {
    setPhase({ kind: 'edit' });
    setText('');
    setCopy('idle');
    setSaved([]);
    if (!shownId) return;
    let live = true;
    api
      .listMatchups(shownId)
      .then((m) => live && setSaved(m.plans.flatMap((p) => (p.guide ? [p.guide] : []))))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, shownId]);

  // The view that replaces the one in use takes the focus: never lost with the button that left.
  const shown = phase.kind;
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    const id = shown === 'preview' ? ids.preview : shown === 'done' ? ids.done : ids.answer;
    document.getElementById(id)?.focus();
  }, [shown, ids.preview, ids.done, ids.answer]);
  const go = (next: Phase) => {
    if (next.kind !== phase.kind) moved.current = true;
    setPhase(next);
  };

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
  };

  const check = () => {
    if (!deck) return;
    const parsed = parseGuideImport(text);
    if (!parsed.ok) {
      setPhase({ kind: 'edit', error: parsed.error });
      return;
    }
    const preview = previewGuideImport(parsed.value, deck, pool);
    setChanging([]);
    go({
      kind: 'preview',
      deckId: deck.id,
      preview,
      targets: initialTargets(preview),
      picked: preview.matchups.map(() => null),
      repaired: parsed.repaired,
    });
  };

  const statuses =
    phase.kind === 'preview'
      ? importStatuses(
          phase.preview,
          // A new name has no guide yet; each row's own key keeps two new names apart.
          phase.targets.map((t, i) => (t === NEW ? `${NEW}:${i}` : t)),
          saved,
        )
      : [];
  const included =
    phase.kind === 'preview'
      ? statuses.map((st, i) => importable(st) && (phase.picked[i] ?? st === 'new'))
      : [];
  const count = included.filter(Boolean).length;

  const confirm = async () => {
    if (phase.kind !== 'preview' || !deck || deck.id !== phase.deckId || count === 0) return;
    setPhase({ ...phase, busy: true, notice: '' });
    // New opponent deck names first; a row whose status that changes (the name existed and has a
    // guide, or two rows became one opponent) sends the player back to the preview.
    const targets = [...phase.targets];
    let created = false;
    for (const [i, m] of phase.preview.matchups.entries()) {
      if (!included[i] || targets[i] !== NEW) continue;
      const added = await api
        .addCustomArchetype?.({ name: m.opponent, format: deck.format })
        .catch(() => null);
      if (!added) {
        setPhase({ ...phase, targets, busy: false, notice: s.aiFailArchetype });
        return;
      }
      targets[i] = added.id;
      created = true;
    }
    if (
      created &&
      importStatuses(phase.preview, targets, saved).some((st, i) => included[i] && st !== statuses[i])
    ) {
      onImported(true);
      setPhase({ ...phase, targets, busy: false, notice: s.aiFailArchetype });
      return;
    }
    const guides = phase.preview.matchups.flatMap((m, i) =>
      included[i] ? [{ opponentArchetypeId: targets[i] ?? '', plan: importPlan(m), notes: m.notes }] : [],
    );
    const result = await api
      .importGuides({ deckId: deck.id, guides })
      .catch((): GuideImportResult => ({ ok: false, reason: 'invalid' }));
    if (result.ok) {
      onImported(created);
      setText('');
      go({ kind: 'done', saved: result.saved, deck: deck.name });
      return;
    }
    if (created) onImported(true);
    const failure =
      result.reason === 'cards'
        ? s.aiFailCards
        : result.reason === 'archetype'
          ? s.aiFailArchetype
          : result.reason === 'no-deck'
            ? s.guideNoDeck
            : s.planSaveError;
    setPhase({ ...phase, targets, busy: false, notice: failure });
  };

  const errorText = (e: GuideImportError): string => {
    switch (e.kind) {
      case 'empty':
        return s.aiErrEmpty;
      case 'too-large':
        return interpolate(s.aiErrTooLarge, { max: e.max.toLocaleString(locale) });
      case 'no-json':
        return s.aiErrNoJson;
      case 'truncated':
        return s.aiErrTruncated;
      case 'syntax':
        return e.line === null
          ? s.aiErrSyntaxNoPos
          : interpolate(s.aiErrSyntax, { line: String(e.line), column: String(e.column ?? 1) });
      case 'schema':
        return s.aiErrSchema;
    }
  };

  const step =
    phase.kind === 'preview' || phase.kind === 'done' ? 3 : text.trim() ? 2 : copy === 'idle' ? 0 : 1;

  const statusLabel: Record<ImportRowStatus, string> = {
    new: s.aiStatusNew,
    replace: s.aiStatusReplace,
    same: s.aiStatusSame,
    'needs-archetype': s.aiStatusPick,
    'card-errors': s.aiStatusCards,
    duplicate: s.aiStatusDuplicate,
  };

  const cardIssue = (c: ImportCard, side: 'in' | 'out'): string | null => {
    if (c.issue === 'unknown') return interpolate(s.aiCardUnknown, { card: c.name });
    if (c.issue === 'wrong-zone')
      return interpolate(side === 'in' ? s.aiCardMainNotSide : s.aiCardSideNotMain, { card: c.name });
    if (c.issue === 'too-many')
      return interpolate(side === 'in' ? s.warnNotInSideboard : s.warnNotInMainboard, {
        card: c.name,
        wanted: String(c.count),
        available: String(c.available),
      });
    return null;
  };

  const cards = (list: readonly ImportCard[], side: 'in' | 'out') =>
    list.length === 0 ? (
      <p className="text-ink-300">—</p>
    ) : (
      <ul>
        {list.map((c) => {
          const issue = cardIssue(c, side);
          return (
            <li
              key={c.name}
              className={issue ? 'text-warn-400' : side === 'in' ? 'text-lens-300' : 'text-ink-200'}
            >
              <span className="font-mono tabular-nums">
                {side === 'in' ? '+' : '−'}
                {c.count}
              </span>{' '}
              {issue ?? c.name}
            </li>
          );
        })}
      </ul>
    );

  /** A saved plan's entries, shown like the imported ones (never flagged). */
  const asCards = (entries: readonly { name: string; count: number }[]): ImportCard[] =>
    entries.map((e) => ({ ...e, available: e.count, issue: null }));

  if (decks.length === 0)
    return (
      <section aria-labelledby={ids.heading} className={card}>
        <h2 id={ids.heading} className="font-display text-base font-semibold text-ink-50">
          {s.aiTitle}
        </h2>
        <p className="text-sm text-ink-300">{s.guideNoDeck}</p>
      </section>
    );

  const noSideboard = Boolean(deck && deck.sideboard.length === 0);

  return (
    <section aria-labelledby={ids.heading} className="space-y-4">
      <div className={card}>
        <h2 id={ids.heading} className="font-display text-base font-semibold text-ink-50">
          {s.aiTitle}
        </h2>
        <p className="text-xs text-ink-300">{s.aiHint}</p>
        <ol aria-label={s.aiStepsLabel} className="grid gap-2 @3xl:grid-cols-4">
          {STEPS.map(([title, hint], i) => (
            <li
              key={title}
              aria-current={i === step ? 'step' : undefined}
              className={`flex min-w-0 items-center gap-2 rounded-xl border p-2 ${
                i === step ? 'border-lens-400/50 bg-lens-400/15' : 'border-ink-50/8'
              }`}
            >
              {i > 0 && (
                <span aria-hidden="true" className="text-ink-300">
                  →
                </span>
              )}
              <span
                className={`grid size-11 shrink-0 place-items-center rounded-full font-mono text-sm font-semibold ${
                  i < step ? 'bg-lens-400 text-ink-950' : i === step ? 'text-lens-300' : 'text-ink-300'
                }`}
              >
                {i < step ? '✓' : i + 1}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink-50">{s[title]}</span>
                <span className="block text-xs text-ink-300">{s[hint]}</span>
              </span>
            </li>
          ))}
        </ol>
        <DeckScope s={s} scope={scope} />
      </div>

      {deck && phase.kind !== 'preview' && phase.kind !== 'done' && (
        <div className={card}>
          {noSideboard ? (
            <p className="text-sm text-ink-300">{s.aiNoSideboard}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className={text.trim() ? button : primary}
                  onClick={() => void copyPrompt()}
                >
                  {copy === 'copied' ? s.aiCopiedShort : s.aiCopyPrompt}
                </button>
                {/* Always mounted (announced reliably). A copy that worked is said by the button itself
                    and read out here, so nothing below moves; only a blocked copy shows a line. */}
                <p role="status" className={copy === 'failed' ? 'text-sm text-warn-400' : 'sr-only'}>
                  {copy === 'copied' ? s.aiCopied : copy === 'failed' ? s.aiCopyFailed : ''}
                </p>
              </div>
              <details open={copy === 'failed' || undefined} className="text-sm text-ink-200">
                <summary className="min-h-11 cursor-pointer py-2">{s.aiShowPrompt}</summary>
                <textarea
                  id={ids.prompt}
                  aria-label={s.aiShowPrompt}
                  readOnly
                  rows={8}
                  className="w-full rounded-xl border border-ink-50/10 bg-ink-800 p-2 font-mono text-xs text-ink-50"
                  value={prompt}
                  onFocus={(e) => e.currentTarget.select()}
                />
              </details>
              <label className="grid gap-1 text-xs text-ink-300" htmlFor={ids.answer}>
                {s.aiAnswer}
                <textarea
                  id={ids.answer}
                  rows={6}
                  maxLength={MAX_GUIDE_IMPORT_CHARS}
                  spellCheck={false}
                  autoComplete="off"
                  aria-invalid={phase.kind === 'edit' && phase.error ? true : undefined}
                  aria-describedby={phase.kind === 'edit' && phase.error ? `${ids.answer}-error` : undefined}
                  className="w-full rounded-xl border border-ink-50/10 bg-ink-800 p-2 font-mono text-xs text-ink-50"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (phase.kind === 'edit' && phase.error) setPhase({ kind: 'edit' });
                  }}
                />
              </label>
              <button type="button" className={text.trim() ? primary : button} onClick={check}>
                {s.aiCheck}
              </button>
              {phase.kind === 'edit' && phase.error && (
                <div id={`${ids.answer}-error`} role="alert" className={notice}>
                  <p>{errorText(phase.error)}</p>
                  {phase.error.kind === 'schema' && (
                    <ul className="mt-1 list-disc pl-4 font-mono">
                      {phase.error.issues.map((issue) => (
                        <li key={`${issue.path}-${issue.problem}`}>
                          {interpolate(
                            issue.problem === 'missing'
                              ? s.aiIssueMissing
                              : issue.problem === 'type'
                                ? s.aiIssueType
                                : s.aiIssueRange,
                            { path: issue.path },
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {deck && phase.kind === 'preview' && (
        <div className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id={ids.preview} tabIndex={-1} className="font-display text-sm font-semibold text-ink-50">
              {s.aiPreview}
            </h3>
            <span className="rounded-full bg-ink-50/8 px-2 py-0.5 font-mono text-xs tabular-nums text-ink-100">
              {interpolate(s.aiReadyCount, {
                selected: String(count),
                ready: String(statuses.filter(importable).length),
                total: String(statuses.length),
              })}
            </span>
          </div>
          {phase.preview.otherDeck && (
            <p role="alert" className={notice}>
              {interpolate(s.aiOtherDeck, { name: phase.preview.otherDeck, deck: deck.name })}
            </p>
          )}
          {phase.repaired && <p className={notice}>{s.aiRepaired}</p>}
          <ul className="space-y-3">
            {phase.preview.matchups.map((m, i) => {
              const status = statuses[i] ?? 'needs-archetype';
              const target = phase.targets[i] ?? '';
              const existing = saved.find((g) => g.opponentArchetypeId === target);
              const options = [
                { value: '', label: s.aiChoose },
                ...pool
                  .map((a) => ({ value: a.id, label: a.name }))
                  .sort((a, b) => a.label.localeCompare(b.label)),
                ...(api.addCustomArchetype && m.match.kind === 'none'
                  ? [{ value: NEW, label: interpolate(s.aiNewName, { name: m.opponent }) }]
                  : []),
              ];
              const ok = importable(status);
              return (
                <li
                  // biome-ignore lint/suspicious/noArrayIndexKey: the rows of one preview never move.
                  key={i}
                  className="space-y-2 rounded-xl border border-ink-50/8 p-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex min-h-11 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        className="size-5 accent-lens-500"
                        aria-label={interpolate(s.aiImportRow, { opponent: m.opponent })}
                        checked={included[i] ?? false}
                        disabled={!ok || phase.busy}
                        onChange={(e) =>
                          setPhase({
                            ...phase,
                            picked: phase.picked.map((p, j) => (j === i ? e.target.checked : p)),
                          })
                        }
                      />
                      <span className="font-display text-sm font-semibold text-ink-50">{m.opponent}</span>
                    </label>
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-xs ${
                        status === 'new'
                          ? 'bg-lens-400/15 text-lens-300'
                          : status === 'same'
                            ? 'bg-ink-50/8 text-ink-200'
                            : 'bg-warn-400/10 text-warn-400'
                      }`}
                    >
                      {statusLabel[status]}
                    </span>
                  </div>
                  {m.cardErrors === 0 &&
                  m.match.kind === 'exact' &&
                  target === m.match.id &&
                  !changing.includes(i) ? (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="text-xs text-ink-300">{s.guideArchetype}</span>
                      <span className="font-semibold text-ink-50">{name(target)}</span>
                      <button
                        type="button"
                        className={button}
                        aria-label={interpolate(s.aiChangeLabel, { opponent: m.opponent })}
                        disabled={phase.busy === true}
                        onClick={() => {
                          focusRow.current = i;
                          setChanging([...changing, i]);
                        }}
                      >
                        {s.aiChange}
                      </button>
                    </div>
                  ) : m.cardErrors === 0 ? (
                    <div
                      ref={(el) => {
                        if (el) rows.current.set(i, el);
                        else rows.current.delete(i);
                      }}
                    >
                      <Select
                        label={interpolate(s.aiTargetLabel, { opponent: m.opponent })}
                        value={target}
                        options={options}
                        disabled={phase.busy === true}
                        onChange={(value) =>
                          setPhase({
                            ...phase,
                            notice: '',
                            targets: phase.targets.map((t, j) => (j === i ? value : t)),
                            picked: phase.picked.map((p, j) => (j === i ? null : p)),
                          })
                        }
                      />
                    </div>
                  ) : null}
                  {m.match.kind === 'close' && target === m.match.id && (
                    <p className="text-xs text-ink-300">{s.aiClose}</p>
                  )}
                  <div className="grid gap-2 text-xs md:grid-cols-2">
                    <div>
                      <p className="font-semibold text-ink-200">{s.guideIn}</p>
                      {cards(m.in, 'in')}
                    </div>
                    <div>
                      <p className="font-semibold text-ink-200">{s.guideOut}</p>
                      {cards(m.out, 'out')}
                    </div>
                  </div>
                  <p className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-full bg-ink-50/8 px-2 py-0.5 font-mono tabular-nums text-ink-100">
                      {interpolate(s.planBalance, {
                        incoming: String(m.incoming),
                        outgoing: String(m.outgoing),
                      })}
                    </span>
                    <span className={m.incoming === m.outgoing ? 'text-lens-300' : 'text-warn-400'}>
                      {m.incoming === m.outgoing
                        ? s.planBalanced
                        : interpolate(s.warnUnbalanced, {
                            incoming: String(m.incoming),
                            outgoing: String(m.outgoing),
                          })}
                    </span>
                  </p>
                  {m.cardErrors > 0 && <p className="text-xs text-ink-300">{s.aiCardsHelp}</p>}
                  {m.notes && (
                    <p className="text-xs text-ink-200">
                      {m.notes.split('\n').map((line, j) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: lines of one note, never reordered.
                        <span key={j} className="block">
                          {line}
                        </span>
                      ))}
                    </p>
                  )}
                  {existing && status === 'replace' && (
                    <div className={`${notice} space-y-1`}>
                      <p className="font-semibold text-warn-400">{s.aiSavedNow}</p>
                      <div className="grid gap-2 md:grid-cols-2">
                        <div>
                          <p className="font-semibold text-ink-200">{s.guideIn}</p>
                          {cards(asCards(existing.plan.in), 'in')}
                        </div>
                        <div>
                          <p className="font-semibold text-ink-200">{s.guideOut}</p>
                          {cards(asCards(existing.plan.out), 'out')}
                        </div>
                      </div>
                      {existing.notes && <p className="text-ink-200">{existing.notes}</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={primary}
              disabled={count === 0 || phase.busy}
              onClick={() => void confirm()}
            >
              {plural(locale, count, { one: s.aiConfirmOne, other: s.aiConfirm })}
            </button>
            <button type="button" className={button} onClick={() => go({ kind: 'edit' })}>
              {s.aiBack}
            </button>
          </div>
          {phase.notice && (
            <p role="alert" className={notice}>
              {phase.notice}
            </p>
          )}
        </div>
      )}

      {phase.kind === 'done' && (
        <div className={card}>
          <p id={ids.done} tabIndex={-1} role="status" className="text-sm text-lens-300">
            {plural(locale, phase.saved, { one: s.aiDoneOne, other: s.aiDone }, { deck: phase.deck })}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={primary} onClick={onOpenGuides}>
              {s.aiOpenGuides}
            </button>
            <button type="button" className={button} onClick={() => go({ kind: 'edit' })}>
              {s.aiAgain}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
