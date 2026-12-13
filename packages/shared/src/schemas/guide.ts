import { z } from 'zod';
import { DeckIdSchema } from './deck.ts';
import { SideboardPlanSchema } from './match.ts';

/** A sideboard plan for one deck against one opponent archetype (Step 4). */
export const SideboardGuideSchema = z.strictObject({
  id: z.uuid(),
  deckId: DeckIdSchema,
  opponentArchetypeId: z.string().min(1).max(80),
  plan: SideboardPlanSchema,
  notes: z.string().max(1000),
  updatedAt: z.iso.datetime(),
});
export type SideboardGuide = z.infer<typeof SideboardGuideSchema>;
