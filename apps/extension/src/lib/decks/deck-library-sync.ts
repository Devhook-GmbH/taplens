import { syncExternalDecks } from '@taplens/shared';
import { BridgeExternalDeckSchema, MAX_LIBRARY_DECKS } from '@taplens/shared/endstep/deck-library';
import * as z from 'zod/mini';
import type { DeckRepository } from '../db/deck-repository';
import { StorageFullError } from '../errors';
import type { DeckLibrarySyncResult } from '../messaging';

const LibrarySchema = z.array(BridgeExternalDeckSchema).check(z.maxLength(MAX_LIBRARY_DECKS));

/**
 * Background side of the saved-decks sync (ADR-0022): the list is validated again (a content
 * script message is a trust boundary), merged with the stored decks (syncExternalDecks) and saved.
 * Returns the ids of the decks saved, for the optional account sync.
 */
export const syncDeckLibrary = async (
  raw: unknown,
  deps: { decks: DeckRepository; now: () => Date; newId: () => string },
): Promise<{ result: DeckLibrarySyncResult; savedIds: string[] }> => {
  const parsed = LibrarySchema.safeParse(raw);
  if (!parsed.success) return { result: { ok: false, reason: 'invalid' }, savedIds: [] };
  const { saves, created, revised, updated, unchanged } = syncExternalDecks(
    await deps.decks.list(),
    parsed.data,
    deps,
  );
  const savedIds: string[] = [];
  try {
    for (const deck of saves) {
      await deps.decks.save(deck);
      savedIds.push(deck.id);
    }
  } catch (error) {
    if (error instanceof StorageFullError) return { result: { ok: false, reason: 'storage' }, savedIds };
    throw error;
  }
  return { result: { ok: true, created, revised, updated, unchanged }, savedIds };
};
