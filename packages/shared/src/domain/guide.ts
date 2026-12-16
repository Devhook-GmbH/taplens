import type { CardEntry } from '../schemas/card.ts';
import type { Deck } from '../schemas/deck.ts';
import type { SideboardPlan } from '../schemas/match.ts';

export type PlanWarning =
  | {
      readonly kind: 'not-in-sideboard';
      readonly card: string;
      readonly wanted: number;
      readonly available: number;
    }
  | {
      readonly kind: 'not-in-mainboard';
      readonly card: string;
      readonly wanted: number;
      readonly available: number;
    }
  | { readonly kind: 'unbalanced'; readonly incoming: number; readonly outgoing: number };

const count = (entries: readonly CardEntry[]) => entries.reduce((n, e) => n + e.count, 0);

/** What does not fit the deck: cards brought in beyond the sideboard, out beyond the main deck, size change. */
export const checkPlanAgainstDeck = (
  plan: SideboardPlan,
  deck: Pick<Deck, 'mainboard' | 'sideboard'>,
): PlanWarning[] => {
  const copies = (entries: readonly CardEntry[], name: string) =>
    entries.find((e) => e.name === name)?.count ?? 0;
  const warnings: PlanWarning[] = [];
  for (const e of plan.in) {
    const available = copies(deck.sideboard, e.name);
    if (e.count > available)
      warnings.push({ kind: 'not-in-sideboard', card: e.name, wanted: e.count, available });
  }
  for (const e of plan.out) {
    const available = copies(deck.mainboard, e.name);
    if (e.count > available)
      warnings.push({ kind: 'not-in-mainboard', card: e.name, wanted: e.count, available });
  }
  if (count(plan.in) !== count(plan.out))
    warnings.push({ kind: 'unbalanced', incoming: count(plan.in), outgoing: count(plan.out) });
  return warnings;
};
