import { cardKey } from '../metagame/card-key.ts';
import type { CardEntry, Format } from '../schemas/card.ts';
import { type Deck, type DeckRevision, MAX_DECK_REVISIONS } from '../schemas/deck.ts';
import { revisionList } from './deck-lists.ts';

/**
 * Read-only sync of the player's own saved decks from the game client (ADR-0022). Pure: the
 * caller passes the decks stored locally and the decks just read, and saves what comes back.
 *
 * - A deck seen for the first time becomes a 'synced' deck (its list is the saved base list).
 * - A deck whose main deck changed records a revision against the base list (+X / −Y), which
 *   becomes the current one, so win rates per revision show what the change did. Going back to the
 *   base list or to an earlier revision just points at it again: no duplicate revisions.
 * - A change too large to be a revision (more than MAX_REVISION_ENTRIES cards in or out, or no room
 *   left for revisions) continues in a new synced deck; the old one keeps its matches and history,
 *   and its link, marked `supersededBy` the new one: it is the same client deck (ADR-0030), so its
 *   sideboard memory carries over, but only the new one follows the client from now on.
 * - Name, format, folder and sideboard follow the client.
 * - A deck missing from the client is never deleted here: its matches and guides stay.
 */

export const MAX_REVISION_ENTRIES = 30;

/** One of the player's saved decks as read from the game client (already validated and bounded). */
export interface ExternalDeck {
  readonly id: string;
  readonly name: string;
  readonly format: Format;
  /** Folder / category on the client; null = none. */
  readonly folder: string | null;
  readonly mainboard: readonly CardEntry[];
  readonly sideboard: readonly CardEntry[];
}

export interface DeckSyncResult {
  /** Decks to save (new, changed, or unlinked by a re-base). */
  readonly saves: readonly Deck[];
  readonly created: number;
  readonly revised: number;
  readonly updated: number;
  readonly unchanged: number;
}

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

const sameList = (a: readonly CardEntry[], b: readonly CardEntry[]) => {
  const { added, removed } = listDiff(a, b);
  return added.length === 0 && removed.length === 0;
};

const copy = (entries: readonly CardEntry[]) => entries.map(({ name, count }) => ({ name, count }));

/** The local deck that follows the client's deck `externalId` now (never a superseded one). */
export const linkedDeck = (decks: readonly Deck[], externalId: string): Deck | undefined =>
  decks
    .filter(
      (d) => d.external?.source === 'endstep' && d.external.id === externalId && d.supersededBy === undefined,
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id))[0];

const withoutCurrent = (deck: Deck): Deck => {
  const { currentRevisionId: _, ...rest } = deck;
  return rest;
};

export const syncExternalDecks = (
  existing: readonly Deck[],
  incoming: readonly ExternalDeck[],
  deps: { now: () => Date; newId: () => string },
): DeckSyncResult => {
  const at = deps.now().toISOString();
  const saves: Deck[] = [];
  let created = 0;
  let revised = 0;
  let updated = 0;
  let unchanged = 0;

  const create = (source: ExternalDeck): Deck => ({
    id: deps.newId(),
    name: source.name,
    format: source.format,
    mainboard: copy(source.mainboard),
    sideboard: copy(source.sideboard),
    createdAt: at,
    updatedAt: at,
    origin: 'synced',
    external: { source: 'endstep', id: source.id },
    ...(source.folder ? { folder: source.folder } : {}),
  });

  const seen = new Set<string>();
  for (const source of incoming) {
    if (seen.has(source.id)) continue;
    seen.add(source.id);
    const deck = linkedDeck(existing, source.id);
    if (!deck) {
      saves.push(create(source));
      created++;
      continue;
    }

    // Metadata that simply follows the client.
    let next: Deck = { ...deck, name: source.name, format: source.format };
    if (source.folder) next.folder = source.folder;
    else delete next.folder;
    if (!sameList(deck.sideboard, source.sideboard)) next.sideboard = copy(source.sideboard);

    // The main deck: same as now, the base list, a known revision, a new revision, or a new deck.
    const revisions = deck.revisions ?? [];
    const current = revisions.find((r) => r.id === deck.currentRevisionId);
    let listChanged = false;
    if (!sameList(revisionList(deck, current), source.mainboard)) {
      listChanged = true;
      const known = revisions.find((r) => sameList(revisionList(deck, r), source.mainboard));
      if (sameList(deck.mainboard, source.mainboard)) next = withoutCurrent(next);
      else if (known) next.currentRevisionId = known.id;
      else {
        const { added, removed } = listDiff(deck.mainboard, source.mainboard);
        if (
          added.length <= MAX_REVISION_ENTRIES &&
          removed.length <= MAX_REVISION_ENTRIES &&
          revisions.length < MAX_DECK_REVISIONS
        ) {
          const revision: DeckRevision = { id: deps.newId(), added, removed, createdAt: at };
          next.revisions = [...revisions, revision];
          next.currentRevisionId = revision.id;
        } else {
          // Re-base: the new list continues in a new local deck; the old one keeps its history and
          // its link (same client deck), superseded.
          const successor = create(source);
          saves.push({ ...deck, supersededBy: successor.id, updatedAt: at }, successor);
          created++;
          continue;
        }
      }
    }

    const metadataChanged =
      next.name !== deck.name ||
      next.format !== deck.format ||
      next.folder !== deck.folder ||
      next.sideboard !== deck.sideboard;
    if (!listChanged && !metadataChanged) {
      unchanged++;
      continue;
    }
    saves.push({ ...next, updatedAt: at });
    if (listChanged) revised++;
    else updated++;
  }
  return { saves, created, revised, updated, unchanged };
};
