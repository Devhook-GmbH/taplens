import * as z from 'zod/mini';
import { CardEntrySchema, CardNameSchema, FormatSchema } from './card.ts';
import { DeckIdSchema } from './deck.ts';

export const GameResultSchema = z.enum(['win', 'loss', 'draw']);
export type GameResult = z.infer<typeof GameResultSchema>;

export const SideboardPlanSchema = z.strictObject({
  in: z.array(CardEntrySchema).check(z.maxLength(30)),
  out: z.array(CardEntrySchema).check(z.maxLength(30)),
});
export type SideboardPlan = z.infer<typeof SideboardPlanSchema>;

export const GameSchema = z.strictObject({
  number: z.number().check(z.int(), z.gte(1), z.lte(5)),
  onThePlay: z.boolean(),
  result: z.optional(GameResultSchema),
  opponentCardsSeen: z.array(CardNameSchema).check(z.maxLength(200)),
  sideboardPlan: z.optional(SideboardPlanSchema),
});
export type Game = z.infer<typeof GameSchema>;

export const MatchSchema = z.strictObject({
  id: z.uuid(),
  startedAt: z.iso.datetime(),
  endedAt: z.optional(z.iso.datetime()),
  format: FormatSchema,
  deckId: z.optional(DeckIdSchema),
  /** Archetype confirmed by the user at the end of the match (or best estimate). */
  opponentArchetypeId: z.optional(z.string().check(z.minLength(1))),
  games: z.array(GameSchema).check(z.maxLength(5)),
  result: z.optional(GameResultSchema),
});
export type Match = z.infer<typeof MatchSchema>;
