import { z } from 'zod';
import { CardEntrySchema, CardNameSchema, FormatSchema } from './card.ts';
import { DeckIdSchema } from './deck.ts';

export const GameResultSchema = z.enum(['win', 'loss', 'draw']);
export type GameResult = z.infer<typeof GameResultSchema>;

export const SideboardPlanSchema = z.strictObject({
  in: z.array(CardEntrySchema).max(30),
  out: z.array(CardEntrySchema).max(30),
});
export type SideboardPlan = z.infer<typeof SideboardPlanSchema>;

export const GameSchema = z.strictObject({
  number: z.number().int().min(1).max(5),
  onThePlay: z.boolean(),
  result: GameResultSchema.optional(),
  opponentCardsSeen: z.array(CardNameSchema).max(200),
  sideboardPlan: SideboardPlanSchema.optional(),
});
export type Game = z.infer<typeof GameSchema>;

export const MatchSchema = z.strictObject({
  id: z.uuid(),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().optional(),
  format: FormatSchema,
  deckId: DeckIdSchema.optional(),
  /** Archetype confirmed by the user at the end of the match (or best estimate). */
  opponentArchetypeId: z.string().min(1).optional(),
  games: z.array(GameSchema).max(5),
  result: GameResultSchema.optional(),
});
export type Match = z.infer<typeof MatchSchema>;
