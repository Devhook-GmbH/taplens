import {
  type CardEntry,
  checkPlanAgainstDeck,
  currentList,
  type Deck,
  type Format,
  MAX_GUIDE_IMPORT_MATCHUPS,
  type PlanWarning,
  type SideboardGuide,
  SideboardGuideSchema,
  type SideboardPlan,
} from '@taplens/shared';
import { isOtherArchetype } from '@taplens/shared/other-archetype';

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

/** An AI-assisted import (ADR-0066): guides for ONE deck, confirmed by the player in the preview. */
export interface GuideImportInput {
  readonly deckId: string;
  readonly guides: readonly Omit<GuideInput, 'deckId'>[];
}

export type GuideImportResult =
  | { readonly ok: true; readonly saved: number }
  | { readonly ok: false; readonly reason: 'no-deck' | 'invalid' | 'archetype' | 'cards' };

/** Copies of each card by its exact name (the deck's own spelling: the preview wrote it). */
const copies = (entries: readonly CardEntry[]) => {
  const map = new Map<string, number>();
  for (const e of entries) map.set(e.name, (map.get(e.name) ?? 0) + e.count);
  return map;
};

/** Every card on the side it comes from, by its exact name, once, within the copies there. */
const fits = (side: readonly CardEntry[], pool: readonly CardEntry[]) => {
  const available = copies(pool);
  const names = new Set<string>();
  return side.every((e) => {
    if (names.has(e.name)) return false;
    names.add(e.name);
    return e.count <= (available.get(e.name) ?? 0);
  });
};

/**
 * Re-checks an import that crossed the message boundary, all or nothing (pure: clock and ids
 * injected). The deck is the one named by `deckId` alone: a guide can never land on another deck.
 * Each opponent must be an archetype of the deck's format (catalogue or the player's own name, never
 * "Other"), each only once; each card must be the deck's own on the right side, within its copies.
 * Unbalanced plans pass, as in the editor (the preview showed it).
 */
export const buildGuideImport = (
  input: GuideImportInput,
  deck: Deck | undefined,
  deps: {
    now: () => Date;
    newId: () => string;
    /** The format of an archetype id (catalogue in use or custom name), undefined if unknown. */
    formatOf: (archetypeId: string) => Format | undefined;
  },
): { ok: true; guides: SideboardGuide[] } | Extract<GuideImportResult, { ok: false }> => {
  if (!deck || deck.id !== input?.deckId) return { ok: false, reason: 'no-deck' };
  const list = Array.isArray(input.guides) ? input.guides : [];
  if (list.length === 0 || list.length > MAX_GUIDE_IMPORT_MATCHUPS) return { ok: false, reason: 'invalid' };
  const main = currentList(deck);
  const seen = new Set<string>();
  const guides: SideboardGuide[] = [];
  for (const entry of list) {
    const id = entry?.opponentArchetypeId;
    if (typeof id !== 'string' || isOtherArchetype(id) || seen.has(id))
      return { ok: false, reason: 'archetype' };
    const format = deps.formatOf(id);
    if (!format || (deck.format !== 'other' && format !== deck.format))
      return { ok: false, reason: 'archetype' };
    seen.add(id);
    const built = buildGuide({ ...entry, deckId: deck.id }, deck, deps);
    if (!built.ok) return { ok: false, reason: 'invalid' };
    const { plan } = built.guide;
    if (!fits(plan.in, deck.sideboard) || !fits(plan.out, main)) return { ok: false, reason: 'cards' };
    guides.push(built.guide);
  }
  return { ok: true, guides };
};
