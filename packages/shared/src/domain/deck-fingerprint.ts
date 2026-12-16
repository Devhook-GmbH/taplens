import { cardKey } from '../metagame/card-key.ts';
import type { CardEntry, Format } from '../schemas/card.ts';
import type { Deck } from '../schemas/deck.ts';
import { currentList } from './deck-lists.ts';

/**
 * A deck's identity by its cards alone (ADR-0030): its format, main deck and sideboard, each card
 * under its spelling-independent key (`cardKey`) with its total copies, in a fixed order. Names, ids
 * and dates play no part: a renamed deck, a duplicate import or a copy read again from the client
 * share one fingerprint; two lists one copy apart, or with different sideboards, do not.
 */
type Counts = ReadonlyArray<readonly [string, number]>;

const counted = (entries: readonly CardEntry[]): Counts => {
  const totals = new Map<string, number>();
  for (const { name, count } of entries) {
    const key = cardKey(name);
    if (key.length === 0 || !Number.isInteger(count) || count < 1) continue;
    totals.set(key, (totals.get(key) ?? 0) + count);
  }
  return [...totals].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
};

/** The fingerprint of one card list (a main deck or a sideboard). */
export const cardsFingerprint = (entries: readonly CardEntry[]): string => JSON.stringify(counted(entries));

export interface DeckCards {
  readonly format: Format;
  readonly mainboard: readonly CardEntry[];
  readonly sideboard: readonly CardEntry[];
}

export const deckFingerprint = (deck: DeckCards): string =>
  JSON.stringify([deck.format, counted(deck.mainboard), counted(deck.sideboard)]);

/** A saved deck's fingerprint as it is played now: its current list (base or revision). */
export const savedDeckFingerprint = (deck: Deck): string =>
  deckFingerprint({ format: deck.format, mainboard: currentList(deck), sideboard: deck.sideboard });

/**
 * The ids that are "this deck" for matchup memory: the deck itself and every saved copy of it (same
 * fingerprint). Never other decks of the same archetype. Unknown id ⇒ just that id.
 */
export const sameDeckIds = (decks: readonly Deck[], deckId: string): ReadonlySet<string> => {
  const deck = decks.find((d) => d.id === deckId);
  if (!deck) return new Set([deckId]);
  const print = savedDeckFingerprint(deck);
  return new Set([deckId, ...decks.filter((d) => savedDeckFingerprint(d) === print).map((d) => d.id)]);
};
