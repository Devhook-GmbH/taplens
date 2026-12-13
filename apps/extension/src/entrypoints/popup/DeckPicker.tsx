import { type Archetype, type Deck, deckSize, FormatSchema } from '@taplens/shared';
import { interpolate } from '@taplens/shared/i18n';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { DeckImportInput, DeckImportResult } from '../../lib/decks/deck-service';
import type { ExtensionMessages } from '../../locales';

export interface DeckApi {
  list(): Promise<Deck[]>;
  import(input: DeckImportInput): Promise<DeckImportResult>;
  remove(id: string): Promise<void>;
}

/** The active-deck preference (chrome.storage in production, a fake in tests). */
export interface ActiveDeckPort {
  getValue(): Promise<string>;
  setValue(value: string): Promise<void>;
}

type Strings = ExtensionMessages['popup'];
const FORMATS = FormatSchema.options;
const formatLabel = (format: string, strings: Strings) =>
  format === 'other' ? strings.deckFormatOther : format.charAt(0).toUpperCase() + format.slice(1);

/**
 * Picks the deck being played (linked to every saved match) and imports pasted decklists.
 * Zero clutter: one row in the popup; importing opens a native modal dialog (focus moves in, Esc
 * closes, focus returns to the button).
 */
export const DeckPicker = ({
  strings,
  api,
  active,
  archetypes = [],
}: {
  strings: Strings;
  api: DeckApi;
  active: ActiveDeckPort;
  /** Catalogue for the optional deck archetype (used only by opt-in anonymous statistics). */
  archetypes?: readonly Archetype[];
}) => {
  const [decks, setDecks] = useState<Deck[]>([]);
  const [selected, setSelected] = useState('');
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [format, setFormat] = useState<string>('modern');
  const [text, setText] = useState('');
  const [archetypeId, setArchetypeId] = useState('');
  const [result, setResult] = useState<DeckImportResult | 'error' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const ids = {
    archetype: useId(),
    select: useId(),
    name: useId(),
    format: useId(),
    list: useId(),
    hint: useId(),
    title: useId(),
  };

  const refresh = useCallback(async () => {
    // Never let an unreachable background (or a port that throws synchronously) break the popup.
    const [list, current] = await Promise.all([
      Promise.resolve()
        .then(() => api.list())
        .then((value): Deck[] => (Array.isArray(value) ? value : []))
        .catch((): Deck[] => []),
      Promise.resolve()
        .then(() => active.getValue())
        .then((value) => (typeof value === 'string' ? value : ''))
        .catch(() => ''),
    ]);
    setDecks(list);
    setSelected(list.some((d) => d.id === current) ? current : '');
  }, [api, active]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog || dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, [open]);

  const choose = async (id: string) => {
    setSelected(id);
    setNotice(null);
    await active.setValue(id).catch(() => undefined);
  };

  const save = async () => {
    try {
      const outcome = await api.import({ name, format, text, ...(archetypeId ? { archetypeId } : {}) });
      setResult(outcome);
      if (!outcome.ok) return;
      await active.setValue(outcome.deck.id).catch(() => undefined);
      setNotice(strings.deckSaved);
      closeDialog();
      await refresh();
    } catch {
      setResult('error');
    }
  };

  const remove = async (deck: Deck) => {
    await api.remove(deck.id).catch(() => undefined);
    await refresh();
  };

  const closeDialog = () => {
    const dialog = dialogRef.current;
    if (dialog?.open && typeof dialog.close === 'function') dialog.close();
    else resetDialog();
  };

  const resetDialog = () => {
    setOpen(false);
    setName('');
    setText('');
    setArchetypeId('');
    setResult(null);
  };

  const current = decks.find((d) => d.id === selected);

  return (
    <section className="space-y-2 rounded-2xl bg-ink-900 p-3" aria-labelledby={ids.select}>
      <div className="flex items-center justify-between gap-3">
        <label id={ids.select} htmlFor={`${ids.select}-input`} className="text-sm font-medium text-ink-100">
          {strings.deck}
        </label>
        <select
          id={`${ids.select}-input`}
          value={selected}
          onChange={(event) => void choose(event.target.value)}
          className="min-h-11 max-w-[60%] cursor-pointer truncate rounded-xl border border-white/10 bg-ink-800 px-2 text-sm text-ink-50"
        >
          <option value="">{strings.deckNone}</option>
          {decks.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>
      {current && (
        <div className="flex items-center justify-between gap-2 text-xs text-ink-300">
          <span>
            {formatLabel(current.format, strings)} ·{' '}
            {interpolate(strings.deckCount, { count: String(deckSize(current.mainboard)) })}
          </span>
          <button
            type="button"
            onClick={() => void remove(current)}
            className="min-h-11 cursor-pointer rounded-full px-3 text-ink-300 hover:bg-white/5 hover:text-ink-50"
          >
            {interpolate(strings.deckDelete, { name: current.name })}
          </button>
        </div>
      )}
      {notice && (
        <p role="status" className="text-xs text-lens-300">
          {notice}
        </p>
      )}
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setNotice(null);
          setOpen(true);
        }}
        className="min-h-11 w-full cursor-pointer rounded-full border border-white/10 text-sm text-ink-200 transition hover:bg-white/5"
      >
        {strings.deckImport}
      </button>

      {open && (
        <dialog
          ref={dialogRef}
          aria-labelledby={ids.title}
          onClose={resetDialog}
          className="m-auto w-[calc(100%-1.5rem)] max-w-sm rounded-2xl border border-white/10 bg-ink-950 p-0 text-ink-100 shadow-float backdrop:bg-ink-950/70"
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
                onClick={closeDialog}
                aria-label={strings.close}
                className="grid size-11 cursor-pointer place-items-center rounded-full text-ink-300 hover:bg-white/5 hover:text-ink-50"
              >
                <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
                  <path
                    d="m4 4 8 8M12 4l-8 8"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  />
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
              onChange={(event) => setName(event.target.value)}
              className="min-h-11 w-full rounded-xl border border-white/10 bg-ink-900 px-2 text-sm text-ink-100"
            />
            <label htmlFor={ids.format} className="block text-xs font-medium text-ink-300">
              {strings.deckFormat}
            </label>
            <select
              id={ids.format}
              value={format}
              onChange={(event) => setFormat(event.target.value)}
              className="min-h-11 w-full cursor-pointer rounded-xl border border-white/10 bg-ink-800 px-2 text-sm text-ink-50"
            >
              {FORMATS.map((f) => (
                <option key={f} value={f}>
                  {formatLabel(f, strings)}
                </option>
              ))}
            </select>
            <label htmlFor={ids.archetype} className="block text-xs font-medium text-ink-300">
              {strings.deckArchetype}
            </label>
            <select
              id={ids.archetype}
              value={archetypeId}
              onChange={(event) => setArchetypeId(event.target.value)}
              className="min-h-11 w-full cursor-pointer rounded-xl border border-white/10 bg-ink-800 px-2 text-sm text-ink-50"
            >
              <option value="">{strings.deckArchetypeNone}</option>
              {archetypes
                .filter((a) => a.format === format)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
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
              className="w-full resize-none rounded-xl border border-white/10 bg-ink-900 p-2 font-mono text-xs text-ink-100"
            />
            <p id={ids.hint} className="text-[0.6875rem] text-ink-300">
              {strings.deckListHint}
            </p>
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
      )}
    </section>
  );
};
