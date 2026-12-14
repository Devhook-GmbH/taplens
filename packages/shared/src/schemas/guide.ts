import * as z from 'zod/mini';
import { DeckIdSchema } from './deck.ts';
import { SideboardPlanSchema } from './match.ts';

/** A sideboard plan for one deck against one opponent archetype (Step 4). */
export const SideboardGuideSchema = z.strictObject({
  id: z.uuid(),
  deckId: DeckIdSchema,
  opponentArchetypeId: z.string().check(z.minLength(1), z.maxLength(80)),
  plan: SideboardPlanSchema,
  notes: z.string().check(z.maxLength(1000)),
  updatedAt: z.iso.datetime(),
});
export type SideboardGuide = z.infer<typeof SideboardGuideSchema>;
