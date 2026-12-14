import * as z from 'zod/mini';
import { CardEntrySchema, FormatSchema } from './card.ts';

export const DeckIdSchema = z.uuid();

export const DeckSchema = z.strictObject({
  id: DeckIdSchema,
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(120)),
  format: FormatSchema,
  archetypeId: z.optional(z.string().check(z.minLength(1))),
  mainboard: z.array(CardEntrySchema).check(z.maxLength(250)),
  sideboard: z.array(CardEntrySchema).check(z.maxLength(30)),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Deck = z.infer<typeof DeckSchema>;

export const deckSize = (entries: readonly { count: number }[]): number =>
  entries.reduce((total, entry) => total + entry.count, 0);
