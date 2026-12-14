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

export const DeckSchema = z.strictObject({
  id: DeckIdSchema,
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(120)),
  format: FormatSchema,
  archetypeId: z.optional(z.string().check(z.minLength(1))),
  mainboard: z.array(CardEntrySchema).check(z.maxLength(250)),
  sideboard: z.array(CardEntrySchema).check(z.maxLength(30)),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** 'detected' = catalogued automatically from the cards seen in play (a partial list that grows). */
  origin: z.optional(z.enum(['imported', 'detected'])),
  revisions: z.optional(z.array(DeckRevisionSchema).check(z.maxLength(MAX_DECK_REVISIONS))),
});
export type Deck = z.infer<typeof DeckSchema>;

export const deckSize = (entries: readonly { count: number }[]): number =>
  entries.reduce((total, entry) => total + entry.count, 0);
