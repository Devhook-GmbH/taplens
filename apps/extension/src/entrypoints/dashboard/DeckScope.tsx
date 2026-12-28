import { type Deck, type Format, formatDisplayName, type Match } from '@taplens/shared';
import { useMemo, useState } from 'react';
import { Select } from '../../components/Select';
import type { ExtensionMessages } from '../../locales';

type Strings = ExtensionMessages['dashboard'];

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
 * Format first, then one deck of that format (ADR-0036), as the Sideboard view's tabs pick it: the
 * format played last and its deck played last, unless `initialDeckId` names one.
 */
export const useDeckScope = (decks: readonly Deck[], matches: readonly Match[], initialDeckId?: string) => {
  const ordered = useMemo(() => byRecency(decks, matches), [decks, matches]);
  const formats = useMemo(() => [...new Set(ordered.map((d) => d.format))], [ordered]);
  const [format, setFormat] = useState<Format | ''>(
    () => decks.find((d) => d.id === initialDeckId)?.format ?? '',
  );
  const [deckId, setDeckId] = useState(initialDeckId ?? '');
  const activeFormat = format && formats.includes(format) ? format : (formats[0] ?? '');
  const inFormat = useMemo(() => ordered.filter((d) => d.format === activeFormat), [ordered, activeFormat]);
  return {
    formats,
    activeFormat,
    inFormat,
    deck: inFormat.find((d) => d.id === deckId) ?? inFormat[0],
    pickFormat: (f: Format) => {
      setFormat(f);
      setDeckId('');
    },
    pickDeck: setDeckId,
  };
};

/** The format pills and the deck select of a `useDeckScope`. */
export const DeckScope = ({ s, scope }: { s: Strings; scope: ReturnType<typeof useDeckScope> }) => (
  <>
    <fieldset className="flex flex-wrap gap-2">
      <legend className="sr-only">{s.filterFormat}</legend>
      {scope.formats.map((f) => (
        <button
          key={f}
          type="button"
          aria-pressed={f === scope.activeFormat}
          className={`min-h-11 cursor-pointer rounded-full border px-4 text-sm transition ${
            f === scope.activeFormat
              ? 'border-lens-400/50 bg-lens-400/15 font-semibold text-lens-300'
              : 'border-ink-50/10 text-ink-100 hover:bg-ink-50/5'
          }`}
          onClick={() => scope.pickFormat(f)}
        >
          {formatDisplayName(f)}
        </button>
      ))}
    </fieldset>
    <Select
      label={s.filterDeck}
      value={scope.deck?.id ?? ''}
      options={scope.inFormat.map((d) => ({ value: d.id, label: d.name }))}
      onChange={scope.pickDeck}
    />
  </>
);
