import type { CardEntry, Format } from '../schemas/card.ts';
import { type Deck, type DeckRevision, MAX_DECK_REVISIONS } from '../schemas/deck.ts';
import {
  commandZoneOmission,
  sameDeckList,
  withCommandZone,
  withoutCommandZoneRevisions,
} from './command-zone.ts';
import { listDiff, revisionList } from './deck-lists.ts';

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
 * - Command zone (command-zone.ts): a list that differs only by the commander(s) is the same list.
 *   A deck whose list played lacks the commanders the client lists gets them back (withCommandZone),
 *   without a revision; phantom command-zone revisions recorded before are dropped.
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
    const linked = linkedDeck(existing, source.id);
    if (!linked) {
      saves.push(create(source));
      created++;
      continue;
    }
    const { deck: healed, changed: healedChanged } = withoutCommandZoneRevisions(linked);
    const formats = [healed.format, source.format];
    // A list without its command zone (saved from a match's list): completed, never revised.
    const playing = healed.revisions?.find((r) => r.id === healed.currentRevisionId);
    const missing = commandZoneOmission(source.mainboard, revisionList(healed, playing), formats);
    const deck = missing ? withCommandZone(healed, missing) : healed;

    // Metadata that simply follows the client.
    let next: Deck = { ...deck, name: source.name, format: source.format };
    if (source.folder) next.folder = source.folder;
    else delete next.folder;
    if (!sameList(deck.sideboard, source.sideboard)) next.sideboard = copy(source.sideboard);

    // The main deck: same as now, the base list, a known revision, a new revision, or a new deck.
    const revisions = deck.revisions ?? [];
    const current = revisions.find((r) => r.id === deck.currentRevisionId);
    let listChanged = false;
    if (!sameDeckList(revisionList(deck, current), source.mainboard, formats)) {
      listChanged = true;
      const known = revisions.find((r) => sameDeckList(revisionList(deck, r), source.mainboard, formats));
      if (sameDeckList(deck.mainboard, source.mainboard, formats)) next = withoutCurrent(next);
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
      healedChanged ||
      missing !== null ||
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
