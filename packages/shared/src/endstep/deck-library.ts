import * as z from 'zod/mini';
import { FORMATS } from '../schemas/formats.ts';
import { DECK_LIBRARY_LIMITS as L } from './deck-library-projection.ts';

/**
 * The viewer's saved decks as they cross the bridge (ADR-0022). A module of its own so the
 * background can validate them without bundling the game-message schemas.
 */

const BridgeCardEntry = z.strictObject({
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(L.card)),
  count: z.int().check(z.minimum(1), z.maximum(L.count)),
});

/** Most decks one deck-library message may carry. */
export const MAX_LIBRARY_DECKS = L.decks;

/**
 * One of the viewer's OWN saved decks (ADR-0022): only the deck's id on the client, title, format,
 * folder and public card names with counts. Never owners, user ids, tokens, sharing or timestamps.
 */
export const BridgeExternalDeckSchema = z.strictObject({
  id: z.string().check(z.minLength(1), z.maxLength(L.id)),
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(L.name)),
  format: z.enum(FORMATS),
  folder: z.nullable(z.string().check(z.trim(), z.minLength(1), z.maxLength(L.folder))),
  mainboard: z.array(BridgeCardEntry).check(z.minLength(1), z.maxLength(L.mainEntries)),
  sideboard: z.array(BridgeCardEntry).check(z.maxLength(L.sideEntries)),
});
export type BridgeExternalDeck = z.infer<typeof BridgeExternalDeckSchema>;

/** One entry of the viewer's deck list as it crosses the bridge (ADR-0026): no cards. */
export const BridgeDeckIndexEntrySchema = z.strictObject({
  id: z.string().check(z.regex(/^[0-9a-f-]{36}$/)),
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(L.name)),
  format: z.enum(FORMATS),
  folder: z.nullable(z.string().check(z.trim(), z.minLength(1), z.maxLength(L.folder))),
  cardCount: z.nullable(z.int().check(z.minimum(0), z.maximum(1000))),
});
export type BridgeDeckIndexEntry = z.infer<typeof BridgeDeckIndexEntrySchema>;
export const DeckIndexSchema = z.array(BridgeDeckIndexEntrySchema).check(z.maxLength(L.decks));

/** Most saved decks the tap reads in full after one deck list (the rest: at the next visit). */
export const MAX_DECK_READS = 60;
