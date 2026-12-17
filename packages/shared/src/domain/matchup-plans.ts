import { cardFaceKeys } from '../metagame/card-key.ts';
import type { CardEntry, Format } from '../schemas/card.ts';
import type { SideboardGuide } from '../schemas/guide.ts';
import type { Match, SideboardPlan } from '../schemas/match.ts';
import { isOtherArchetype } from '../schemas/other-archetype.ts';
import { type LearnedPlan, type LearningScope, learnSideboardPlan } from './sideboard-learning.ts';

/**
 * A deck's sideboard plans, matchup by matchup (ADR-0036): the dashboard's table, the PDF guide and
 * the editor all read this one view. A matchup is (deck, its format, opponent archetype), as for the
 * between-games plan (ADR-0030). Pure and local.
 */
export interface MatchupPlan {
  readonly archetypeId: string;
  /** The player's saved guide for the matchup (the deck's own, else one of the same deck). */
  readonly guide: SideboardGuide | null;
  /** Their latest real sideboarding in the matchup, from recorded matches. */
  readonly learned: LearnedPlan | null;
}

export interface DeckMatchups {
  /** Opponent archetypes faced with this deck in its format, most recent first. */
  readonly faced: readonly string[];
  /** One per archetype with a saved guide or recorded swaps. */
  readonly plans: readonly MatchupPlan[];
}

export interface MatchupScope extends Omit<LearningScope, 'archetypeId'> {
  /** Ids in the order that decides between guides: the deck itself first. */
  readonly deckIdOrder: readonly string[];
  /** The format of an opponent archetype id (catalogue in use), or undefined if unknown. */
  readonly formatOf: (archetypeId: string) => Format | undefined;
}

/**
 * Everything the player has for this deck, strictly in its format: a guide for an archetype of
 * another format is left out (an archetype the catalogue no longer knows is kept: its format cannot
 * be told). For a deck of an unknown format ('other') guides are not filtered and nothing is learnt.
 */
export const deckMatchups = (
  matches: readonly Match[],
  guides: readonly SideboardGuide[],
  scope: MatchupScope,
): DeckMatchups => {
  // The archetype of a past match may run the classifier: once per match.
  const memo = new Map<string, string | undefined>();
  const archetypeOf = (m: Match) => {
    if (!memo.has(m.id)) memo.set(m.id, scope.archetypeOf(m));
    return memo.get(m.id);
  };
  const faced: string[] = [];
  if (scope.format !== 'other')
    for (const m of [...matches].sort((a, b) => b.startedAt.localeCompare(a.startedAt))) {
      if (m.deckId === undefined || !scope.deckIds.has(m.deckId) || m.format !== scope.format) continue;
      const id = archetypeOf(m);
      if (id && !isOtherArchetype(id) && !faced.includes(id)) faced.push(id);
    }

  const inFormat = (id: string) => {
    if (scope.format === 'other') return true;
    const format = scope.formatOf(id);
    return format === undefined || format === scope.format;
  };
  const rank = (deckId: string) => {
    const i = scope.deckIdOrder.indexOf(deckId);
    return i === -1 ? scope.deckIdOrder.length : i;
  };
  const guideFor = new Map<string, SideboardGuide>();
  for (const g of guides) {
    if (!scope.deckIds.has(g.deckId) || !inFormat(g.opponentArchetypeId)) continue;
    const current = guideFor.get(g.opponentArchetypeId);
    if (
      !current ||
      rank(g.deckId) < rank(current.deckId) ||
      (rank(g.deckId) === rank(current.deckId) && g.updatedAt > current.updatedAt)
    )
      guideFor.set(g.opponentArchetypeId, g);
  }

  const plans: MatchupPlan[] = [];
  for (const archetypeId of new Set([...guideFor.keys(), ...faced])) {
    const learned = faced.includes(archetypeId)
      ? learnSideboardPlan(matches, { ...scope, archetypeOf, archetypeId })
      : null;
    const guide = guideFor.get(archetypeId) ?? null;
    if (guide || learned) plans.push({ archetypeId, guide, learned });
  }
  return { faced, plans };
};

/** One card of the editor's picker: copies chosen out of those the deck has. */
export interface PickedCard {
  readonly name: string;
  /** Copies in the pool (sideboard for "in", main deck for "out"); for a card no longer there, its chosen copies. */
  readonly available: number;
  readonly count: number;
  /** The plan names a card the pool no longer has (a deck edited since): it can only be taken off. */
  readonly missing: boolean;
}

const sameCard = (a: string, b: string) => {
  const keys = new Set(cardFaceKeys(a));
  return cardFaceKeys(b).some((k) => keys.has(k));
};

/**
 * The picker for one side: every card of the pool with the plan's copies on it (matched by any face,
 * at most the copies the pool has), then the plan's cards the pool no longer has.
 */
export const pickerFor = (pool: readonly CardEntry[], plan: readonly CardEntry[]): PickedCard[] => {
  const used = new Set<number>();
  const rows: PickedCard[] = pool.map((card) => {
    let count = 0;
    plan.forEach((e, i) => {
      if (!used.has(i) && sameCard(card.name, e.name)) {
        used.add(i);
        count += e.count;
      }
    });
    return { name: card.name, available: card.count, count: Math.min(count, card.count), missing: false };
  });
  for (const [i, e] of plan.entries())
    if (!used.has(i)) rows.push({ name: e.name, available: e.count, count: e.count, missing: true });
  return rows;
};

/** One more (+1) or one less (-1) copy of a picker card, within 0 … available. */
export const stepPick = (rows: readonly PickedCard[], name: string, delta: 1 | -1): PickedCard[] =>
  rows.map((r) =>
    r.name === name ? { ...r, count: Math.max(0, Math.min(r.available, r.count + delta)) } : r,
  );

export const pickedEntries = (rows: readonly PickedCard[]): CardEntry[] =>
  rows.filter((r) => r.count > 0).map(({ name, count }) => ({ name, count }));

export const pickedTotal = (rows: readonly PickedCard[]): number => rows.reduce((n, r) => n + r.count, 0);

/**
 * The matchup shows the player's latest choice: their real sideboarding in a match when it is newer
 * than the saved guide (or there is no guide), else the guide. The guide's notes stay with the matchup
 * either way (the editor shows them), and nothing is overwritten: saving in the editor makes the guide
 * the latest again.
 */
export const showsLearned = (m: MatchupPlan): boolean =>
  m.learned !== null && (m.guide === null || m.learned.at > m.guide.updatedAt);

/** The plan a matchup shows (`showsLearned`): the latest of the saved guide and the recorded swaps. */
export const matchupPlan = (m: MatchupPlan): SideboardPlan | null =>
  m.learned && showsLearned(m)
    ? {
        in: m.learned.in.map(({ name, count }) => ({ name, count })),
        out: m.learned.out.map(({ name, count }) => ({ name, count })),
      }
    : (m.guide?.plan ?? null);
