import {
  checkPlanAgainstDeck,
  type Deck,
  type DecklistProblem,
  type PlanWarning,
  parsePlan,
  type SideboardGuide,
  SideboardGuideSchema,
} from '@taplens/shared';

export interface GuideInput {
  readonly deckId: string;
  readonly opponentArchetypeId: string;
  readonly inText: string;
  readonly outText: string;
  readonly notes: string;
}

export type GuideSaveResult =
  | { readonly ok: true; readonly guide: SideboardGuide; readonly warnings: readonly PlanWarning[] }
  | {
      readonly ok: false;
      readonly reason: 'no-deck' | 'invalid';
      readonly side?: 'in' | 'out';
      readonly problems: readonly DecklistProblem[];
    };

/** Builds a guide from the editor input (pure: clock and id injected); warnings never block saving. */
export const buildGuide = (
  input: GuideInput,
  deck: Deck | undefined,
  deps: { now: () => Date; newId: () => string },
): GuideSaveResult => {
  if (!deck) return { ok: false, reason: 'no-deck', problems: [] };
  const parsed = parsePlan(input.inText, input.outText);
  if (!parsed.ok) return { ok: false, reason: 'invalid', side: parsed.side, problems: parsed.problems };
  const candidate = {
    id: deps.newId(),
    deckId: deck.id,
    opponentArchetypeId: input.opponentArchetypeId,
    plan: parsed.plan,
    notes: input.notes.trim().slice(0, 1000),
    updatedAt: deps.now().toISOString(),
  };
  const result = SideboardGuideSchema.safeParse(candidate);
  if (!result.success) return { ok: false, reason: 'invalid', problems: [] };
  return { ok: true, guide: result.data, warnings: checkPlanAgainstDeck(parsed.plan, deck) };
};
