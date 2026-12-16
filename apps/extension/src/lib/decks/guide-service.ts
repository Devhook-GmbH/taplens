import {
  checkPlanAgainstDeck,
  type Deck,
  type PlanWarning,
  type SideboardGuide,
  SideboardGuideSchema,
  type SideboardPlan,
} from '@taplens/shared';

export interface GuideInput {
  readonly deckId: string;
  readonly opponentArchetypeId: string;
  /** Picked on the deck's own cards (ADR-0036): in from its sideboard, out of its main deck. */
  readonly plan: SideboardPlan;
  readonly notes: string;
}

export type GuideSaveResult =
  | { readonly ok: true; readonly guide: SideboardGuide; readonly warnings: readonly PlanWarning[] }
  | { readonly ok: false; readonly reason: 'no-deck' | 'invalid' };

/**
 * Builds a guide from the editor input (pure: clock and id injected). The input crossed a message
 * boundary: the schema validates it again. Warnings (a plan that changes the deck size, a card the
 * deck no longer has) never block saving.
 */
export const buildGuide = (
  input: GuideInput,
  deck: Deck | undefined,
  deps: { now: () => Date; newId: () => string },
): GuideSaveResult => {
  if (!deck) return { ok: false, reason: 'no-deck' };
  const result = SideboardGuideSchema.safeParse({
    id: deps.newId(),
    deckId: deck.id,
    opponentArchetypeId: input.opponentArchetypeId,
    plan: input.plan,
    notes: typeof input.notes === 'string' ? input.notes.trim().slice(0, 1000) : input.notes,
    updatedAt: deps.now().toISOString(),
  });
  if (!result.success) return { ok: false, reason: 'invalid' };
  return { ok: true, guide: result.data, warnings: checkPlanAgainstDeck(result.data.plan, deck) };
};
