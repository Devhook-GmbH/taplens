import { type Archetype, currentList, type Deck, type DeckTextAnalysis, deckSize } from '@taplens/shared';
import { interpolate } from '@taplens/shared/i18n';
import { useCallback, useEffect, useId, useState } from 'react';
import { DeckImportDialog, formatLabel } from '../../components/DeckImportDialog';
import type { DeckImportInput, DeckImportResult } from '../../lib/decks/deck-service';
import type { ExtensionMessages } from '../../locales';

export interface DeckApi {
  list(): Promise<Deck[]>;
  import(input: DeckImportInput): Promise<DeckImportResult>;
  /** Smart import (optional): what a pasted list says about itself. */
  analyze?(text: string): Promise<DeckTextAnalysis>;
  remove(id: string): Promise<void>;
}

/** The active-deck preference (chrome.storage in production, a fake in tests). */
export interface ActiveDeckPort {
  getValue(): Promise<string>;
  setValue(value: string): Promise<void>;
}

type Strings = ExtensionMessages['popup'];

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
  const [notice, setNotice] = useState<string | null>(null);
  const ids = { select: useId() };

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

  const choose = async (id: string) => {
    setSelected(id);
    setNotice(null);
    await active.setValue(id).catch(() => undefined);
  };

  const remove = async (deck: Deck) => {
    await api.remove(deck.id).catch(() => undefined);
    await refresh();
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
          className="min-h-11 max-w-[60%] cursor-pointer truncate rounded-xl border border-ink-50/10 bg-ink-800 px-2 text-sm text-ink-50"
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
            {interpolate(strings.deckCount, { count: String(deckSize(currentList(current))) })}
          </span>
          <button
            type="button"
            onClick={() => void remove(current)}
            className="min-h-11 cursor-pointer rounded-full px-3 text-ink-300 hover:bg-ink-50/5 hover:text-ink-50"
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
        className="min-h-11 w-full cursor-pointer rounded-full border border-ink-50/10 text-sm text-ink-200 transition hover:bg-ink-50/5"
      >
        {strings.deckImport}
      </button>

      {open && (
        <DeckImportDialog
          strings={strings}
          archetypes={archetypes}
          onImport={(input) => api.import(input)}
          {...(api.analyze ? { onAnalyze: api.analyze.bind(api) } : {})}
          onImported={async (deck) => {
            await active.setValue(deck.id).catch(() => undefined);
            setNotice(strings.deckSaved);
            await refresh();
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </section>
  );
};
