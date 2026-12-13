import { z } from 'zod';
import { CardEntrySchema, FormatSchema } from './card.ts';

export const DeckIdSchema = z.uuid();

export const DeckSchema = z.strictObject({
  id: DeckIdSchema,
  name: z.string().trim().min(1).max(120),
  format: FormatSchema,
  archetypeId: z.string().min(1).optional(),
  mainboard: z.array(CardEntrySchema).max(250),
  sideboard: z.array(CardEntrySchema).max(30),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Deck = z.infer<typeof DeckSchema>;

export const deckSize = (entries: readonly { count: number }[]): number =>
  entries.reduce((total, entry) => total + entry.count, 0);
