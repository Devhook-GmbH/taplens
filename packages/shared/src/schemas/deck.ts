import * as z from 'zod/mini';
import { CardEntrySchema, FormatSchema } from './card.ts';

export const DeckIdSchema = z.uuid();

/** Most revisions kept per deck (oldest first); beyond it a variant links to the deck alone. */
export const MAX_DECK_REVISIONS = 50;

/**
 * A recorded variant of a deck: copies added to / removed from its main deck, as observed in play
 * (added) or entered by the player (removed). Win rate per revision = impact of swapping cards.
 */
export const DeckRevisionSchema = z.strictObject({
  id: z.uuid(),
  added: z.array(CardEntrySchema).check(z.maxLength(30)),
  removed: z.array(CardEntrySchema).check(z.maxLength(30)),
  createdAt: z.iso.datetime(),
});
export type DeckRevision = z.infer<typeof DeckRevisionSchema>;

/** Longest folder / category name kept for a deck (the game client's own organisation). */
export const MAX_FOLDER_LENGTH = 80;

/**
 * Where a synced deck comes from: one of the player's own saved decks on the game client, by the
 * client's id (ADR-0022). Read-only: TapLens never writes back.
 */
export const DeckExternalSchema = z.strictObject({
  source: z.literal('endstep'),
  id: z.string().check(z.minLength(1), z.maxLength(128)),
});
export type DeckExternal = z.infer<typeof DeckExternalSchema>;

export const DeckSchema = z.strictObject({
  id: DeckIdSchema,
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(120)),
  format: FormatSchema,
  archetypeId: z.optional(z.string().check(z.minLength(1))),
  mainboard: z.array(CardEntrySchema).check(z.maxLength(250)),
  sideboard: z.array(CardEntrySchema).check(z.maxLength(30)),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /**
   * 'detected' = catalogued automatically from the cards seen in play (a partial list that grows);
   * 'synced' = read from the player's saved decks on the game client (`external`).
   */
  origin: z.optional(z.enum(['imported', 'detected', 'synced'])),
  revisions: z.optional(z.array(DeckRevisionSchema).check(z.maxLength(MAX_DECK_REVISIONS))),
  /** Folder / category the player filed the deck under on the game client. */
  folder: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(MAX_FOLDER_LENGTH))),
  external: z.optional(DeckExternalSchema),
  /**
   * The revision the player plays now (a synced deck that changed since it was first read); absent =
   * the saved list. Draw odds and new matches use this list (currentList).
   */
  currentRevisionId: z.optional(z.uuid()),
  /**
   * The local deck that continued this one when the client's deck changed too much for a revision
   * (ADR-0030): both keep `external`, so they stay one deck for sideboard memory; only the newest
   * (not superseded) one follows the client.
   */
  supersededBy: z.optional(z.uuid()),
});
export type Deck = z.infer<typeof DeckSchema>;

export const deckSize = (entries: readonly { count: number }[]): number =>
  entries.reduce((total, entry) => total + entry.count, 0);
