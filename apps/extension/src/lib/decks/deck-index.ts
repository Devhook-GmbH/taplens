import { DeckIndexSchema, MAX_DECK_READS } from '@taplens/shared/endstep/deck-library';
import * as z from 'zod/mini';

/**
 * Which of the player's saved decks on the game client to read in full (ADR-0026). The deck list
 * carries no cards; a deck is read again only when it is new, its name, format or card count
 * changed, or the last read is older than a week. A deck the player deleted in TapLens is therefore
 * not read back on every visit (only when it changes on the client, or when they open it there).
 * Content-script messages are a trust boundary: the list is validated again here.
 */
export const REREAD_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

const EntrySchema = z.strictObject({
  name: z.string().check(z.maxLength(200)),
  format: z.string().check(z.maxLength(40)),
  cardCount: z.nullable(z.int()),
  /** When the full list was last read; null = still to read. */
  readAt: z.nullable(z.number()),
});
const IndexSchema = z.record(z.string().check(z.maxLength(64)), EntrySchema);
export type DeckIndex = z.infer<typeof IndexSchema>;

export interface DeckIndexStorage {
  getValue(): Promise<unknown>;
  setValue(value: DeckIndex): Promise<void>;
}

const load = async (storage: DeckIndexStorage): Promise<DeckIndex> => {
  const parsed = IndexSchema.safeParse(await storage.getValue().catch(() => null));
  return parsed.success ? parsed.data : {};
};

/** Records the list and answers the ids to read now (at most MAX_DECK_READS, the rest next time). */
export const decksToRead = async (
  raw: unknown,
  deps: { storage: DeckIndexStorage; now: () => number },
): Promise<string[]> => {
  const parsed = DeckIndexSchema.safeParse(raw);
  if (!parsed.success) return [];
  const index = await load(deps.storage);
  const now = deps.now();
  const next: DeckIndex = {};
  const ids: string[] = [];
  for (const deck of parsed.data) {
    const known = index[deck.id];
    const same =
      known !== undefined &&
      known.readAt !== null &&
      known.name === deck.name &&
      known.format === deck.format &&
      known.cardCount === deck.cardCount &&
      now - known.readAt < REREAD_AFTER_MS;
    next[deck.id] = {
      name: deck.name,
      format: deck.format,
      cardCount: deck.cardCount,
      readAt: same ? known.readAt : null,
    };
    if (!same && ids.length < MAX_DECK_READS) ids.push(deck.id);
  }
  // Decks gone from the client are forgotten; the saved copies in TapLens stay.
  await deps.storage.setValue(next).catch(() => undefined);
  return ids;
};

/** A deck's full list was read (by the tap, or because the player opened it): not to read again. */
export const markDecksRead = async (
  ids: readonly string[],
  deps: { storage: DeckIndexStorage; now: () => number },
): Promise<void> => {
  const index = await load(deps.storage);
  let touched = false;
  for (const id of ids) {
    const entry = index[id];
    if (entry) {
      index[id] = { ...entry, readAt: deps.now() };
      touched = true;
    }
  }
  if (touched) await deps.storage.setValue(index).catch(() => undefined);
};
