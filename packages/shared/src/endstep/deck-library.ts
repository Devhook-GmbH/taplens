import * as z from 'zod/mini';
import { FORMATS } from '../schemas/formats.ts';

/**
 * The viewer's saved decks as they cross the bridge (ADR-0022). A module of its own so the
 * background can validate them without bundling the game-message schemas.
 */

const BridgeCardEntry = z.strictObject({
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(200)),
  count: z.int().check(z.minimum(1), z.maximum(250)),
});

/** Most decks one deck-library message may carry. */
export const MAX_LIBRARY_DECKS = 200;

/**
 * One of the viewer's OWN saved decks (ADR-0022): only the deck's id on the client, title, format,
 * folder and public card names with counts. Never owners, user ids, tokens, sharing or timestamps.
 */
export const BridgeExternalDeckSchema = z.strictObject({
  id: z.string().check(z.minLength(1), z.maxLength(128)),
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(120)),
  format: z.enum(FORMATS),
  folder: z.nullable(z.string().check(z.trim(), z.minLength(1), z.maxLength(80))),
  mainboard: z.array(BridgeCardEntry).check(z.minLength(1), z.maxLength(250)),
  sideboard: z.array(BridgeCardEntry).check(z.maxLength(30)),
});
export type BridgeExternalDeck = z.infer<typeof BridgeExternalDeckSchema>;
