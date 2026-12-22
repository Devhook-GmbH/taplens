import {
  type Archetype,
  type Deck,
  type DeckTextAnalysis,
  FormatSchema,
  formatDisplayName,
} from '@taplens/shared';
import { interpolate } from '@taplens/shared/i18n';
import { useEffect, useId, useRef, useState } from 'react';
import type { DeckImportInput, DeckImportResult } from '../lib/decks/deck-service';
import type { ExtensionMessages } from '../locales';
import { Select } from './Select';

type Strings = ExtensionMessages['popup'];
const FORMATS = FormatSchema.options;
export const formatLabel = (format: string, strings: Pick<Strings, 'deckFormatOther'>) =>
  format === 'other' ? strings.deckFormatOther : formatDisplayName(format);

/** Wait after the last keystroke before the pasted list is analysed. */
const ANALYZE_DELAY_MS = 250;

/**
 * Decklist import as a native modal dialog (focus moves in, Esc closes, focus returns to the opener).
 * Shared by the popup and the dashboard: mount it to open it; `onClose` runs however it closes.
 * Smart import: with `onAnalyze`, a pasted list fills the name and the likely format (never over what
 * the player chose), shows its section sizes and offers the formats it fits as one-tap pills.
 */
export const DeckImportDialog = ({
  strings,
  archetypes,
  onImport,
  onImported,
  onClose,
  onAnalyze,
}: {
  strings: Strings;
  /** Catalogue for the optional deck archetype (used only by opt-in anonymous statistics). */
  archetypes: readonly Archetype[];
  onImport: (input: DeckImportInput) => Promise<DeckImportResult>;
  /** The deck was saved: the dialog closes right after. */
  onImported: (deck: Deck) => Promise<void> | void;
  onClose: () => void;
  /** Title, section sizes and likely format of the pasted text (the background holds the catalogue). */
  onAnalyze?: (text: string) => Promise<DeckTextAnalysis>;
}) => {
  const [name, setName] = useState('');
  const [format, setFormat] = useState<string>('modern');
  const [text, setText] = useState('');
  const [archetypeId, setArchetypeId] = useState('');
  const [result, setResult] = useState<DeckImportResult | 'error' | null>(null);
  const [analysis, setAnalysis] = useState<DeckTextAnalysis | null>(null);
  /** What the player set by hand is never replaced by a guess. */
  const chosen = useRef({ name: false, format: false });
  const dialogRef = useRef<HTMLDialogElement>(null);
  const ids = { name: useId(), list: useId(), hint: useId(), title: useId() };

  // Latest callback in a ref: callers pass a new function each render, which must not re-run analysis.
  const analyze = useRef(onAnalyze);
  analyze.current = onAnalyze;
  useEffect(() => {
    const run = analyze.current;
    if (!run || text.trim().length === 0) {
      setAnalysis(null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      run(text)
        .then((next) => {
          if (!live) return;
          setAnalysis(next);
          if (!chosen.current.name && next.name) setName(next.name);
          if (!chosen.current.format && next.format !== 'other') {
            setFormat(next.format);
            setArchetypeId('');
          }
        })
        .catch(() => undefined); // no analysis: the player fills the fields as before
    }, ANALYZE_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [text]);

  const pickFormat = (next: string) => {
    chosen.current.format = true;
    setFormat(next);
    setArchetypeId('');
  };
  const suggested = analysis?.candidates.filter((f) => f !== 'other') ?? [];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, []);

  const close = () => {
    const dialog = dialogRef.current;
    if (dialog?.open && typeof dialog.close === 'function') dialog.close();
    else onClose();
  };

  const save = async () => {
    try {
      const outcome = await onImport({ name, format, text, ...(archetypeId ? { archetypeId } : {}) });
      setResult(outcome);
      if (!outcome.ok) return;
      await onImported(outcome.deck);
      close();
    } catch {
      setResult('error');
    }
  };

  const field = 'min-h-11 w-full rounded-xl border border-ink-50/12 bg-ink-900 px-2 text-sm text-ink-100';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={ids.title}
      onClose={onClose}
      className="m-auto w-[calc(100%-1.5rem)] max-w-md overflow-visible rounded-2xl border border-ink-50/12 bg-ink-950 p-0 text-ink-100 shadow-float backdrop:bg-ink-950/70"
    >
      <form
        method="dialog"
        className="space-y-2 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id={ids.title} className="font-display text-base font-semibold">
            {strings.deckImportTitle}
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label={strings.close}
            className="grid size-11 cursor-pointer place-items-center rounded-full text-ink-300 hover:bg-ink-50/5 hover:text-ink-50"
          >
            <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
              <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <label htmlFor={ids.name} className="block text-xs font-medium text-ink-300">
          {strings.deckName}
        </label>
        <input
          id={ids.name}
          value={name}
          maxLength={120}
          onChange={(event) => {
            chosen.current.name = true;
            setName(event.target.value);
          }}
          className={field}
        />
        <Select
          label={strings.deckFormat}
          value={format}
          options={FORMATS.map((f) => ({ value: f, label: formatLabel(f, strings) }))}
          onChange={pickFormat}
          // Picking the preselected format is a choice too: smart import must not replace it.
          onPick={() => {
            chosen.current.format = true;
          }}
        />
        <Select
          label={strings.deckArchetype}
          value={archetypeId}
          options={[
            { value: '', label: strings.deckArchetypeNone },
            ...archetypes.filter((a) => a.format === format).map((a) => ({ value: a.id, label: a.name })),
          ]}
          onChange={setArchetypeId}
        />
        <label htmlFor={ids.list} className="block text-xs font-medium text-ink-300">
          {strings.deckList}
        </label>
        <textarea
          id={ids.list}
          aria-describedby={ids.hint}
          value={text}
          rows={8}
          maxLength={20_000}
          required
          onChange={(event) => setText(event.target.value)}
          className="w-full resize-none rounded-xl border border-ink-50/12 bg-ink-900 p-2 font-mono text-xs text-ink-100"
        />
        <p id={ids.hint} className="text-[0.6875rem] text-ink-300">
          {strings.deckListHint}
        </p>
        <p aria-live="polite" className="font-mono text-xs tabular-nums text-ink-200">
          {analysis && analysis.mainboard > 0
            ? interpolate(strings.deckDetected, {
                main: String(analysis.mainboard),
                side: String(analysis.sideboard),
              })
            : ''}
        </p>
        {analysis?.source && suggested.length > 0 && (
          <fieldset className="flex flex-wrap items-center gap-1.5">
            <legend className="mb-1 text-xs text-ink-300">{strings.deckFormatLikely}</legend>
            {suggested.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={f === format}
                onClick={() => pickFormat(f)}
                className={`min-h-11 cursor-pointer rounded-full border px-3 text-xs transition focus-visible:outline-2 focus-visible:outline-lens-400 ${
                  f === format
                    ? 'border-lens-400/50 bg-lens-400/15 font-semibold text-lens-300'
                    : 'border-ink-50/12 text-ink-100 hover:bg-ink-50/5'
                }`}
              >
                {formatLabel(f, strings)}
              </button>
            ))}
          </fieldset>
        )}
        {result === 'error' && (
          <p role="alert" className="rounded-xl bg-warn-400/10 p-2 text-xs text-ink-100">
            {strings.deckError}
          </p>
        )}
        {result && result !== 'error' && !result.ok && (
          <div role="alert" className="rounded-xl bg-warn-400/10 p-2 text-xs text-ink-100">
            {result.reason === 'empty' ? (
              <p>{strings.deckEmpty}</p>
            ) : (
              <>
                <p>{strings.deckProblems}</p>
                <ul className="mt-1 list-disc pl-4">
                  {result.problems.slice(0, 8).map((p) => (
                    <li key={p.line}>
                      {interpolate(strings.deckProblemLine, { line: String(p.line), text: p.text })}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        <button
          type="submit"
          className="min-h-11 w-full cursor-pointer rounded-full bg-lens-400 text-sm font-semibold text-ink-950 transition hover:bg-lens-300"
        >
          {strings.deckSave}
        </button>
      </form>
    </dialog>
  );
};
