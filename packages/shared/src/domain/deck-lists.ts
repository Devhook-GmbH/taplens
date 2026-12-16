import { cardKey } from '../metagame/card-key.ts';
import type { CardEntry } from '../schemas/card.ts';
import type { Deck, DeckRevision } from '../schemas/deck.ts';

/*
 * Deck lists with revisions applied. A module of its own, apart from deck recognition: the popup
 * and the dashboard need these two functions, and a module shared by several extension pages is
 * bundled whole into their common chunk (bundle budget, tools/quality).
 */

/** The main deck as it is with a revision applied (base + added − removed). */
export const revisionList = (deck: Deck, revision?: DeckRevision): CardEntry[] => {
  const counts = new Map<string, { name: string; count: number }>();
  const add = (entries: readonly CardEntry[], sign: 1 | -1) => {
    for (const { name, count } of entries) {
      const key = cardKey(name);
      const current = counts.get(key);
      counts.set(key, { name: current?.name ?? name, count: (current?.count ?? 0) + sign * count });
    }
  };
  add(deck.mainboard, 1);
  if (revision) {
    add(revision.added, 1);
    add(revision.removed, -1);
  }
  return [...counts.values()].filter((e) => e.count > 0);
};

/** The main deck the player plays now: the saved list with its current revision applied, if any. */
export const currentList = (deck: Deck): CardEntry[] =>
  revisionList(
    deck,
    deck.currentRevisionId === undefined
      ? undefined
      : deck.revisions?.find((r) => r.id === deck.currentRevisionId),
  );

type Counts = Map<string, { name: string; count: number }>;

const counts = (entries: readonly CardEntry[]): Counts => {
  const map: Counts = new Map();
  for (const { name, count } of entries) {
    const key = cardKey(name);
    const current = map.get(key);
    map.set(key, { name: current?.name ?? name, count: (current?.count ?? 0) + count });
  }
  return map;
};

const byName = (a: CardEntry, b: CardEntry) => a.name.localeCompare(b.name);

/** Copies in `next` but not in `base` (added), and the reverse (removed). */
export const listDiff = (
  base: readonly CardEntry[],
  next: readonly CardEntry[],
): { added: CardEntry[]; removed: CardEntry[] } => {
  const a = counts(base);
  const b = counts(next);
  const added: CardEntry[] = [];
  const removed: CardEntry[] = [];
  for (const [key, { name, count }] of b) {
    const have = a.get(key)?.count ?? 0;
    if (count > have) added.push({ name, count: count - have });
  }
  for (const [key, { name, count }] of a) {
    const have = b.get(key)?.count ?? 0;
    if (count > have) removed.push({ name, count: count - have });
  }
  return { added: added.sort(byName), removed: removed.sort(byName) };
};
