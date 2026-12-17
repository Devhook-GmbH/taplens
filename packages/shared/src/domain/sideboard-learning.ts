import { cardFaceKeys, cardKey } from '../metagame/card-key.ts';
import type { CardEntry, Format } from '../schemas/card.ts';
import type { Match, SideboardPlan } from '../schemas/match.ts';

/**
 * The player's sideboard memory for one matchup (ADR-0025, made strict and latest-first by
 * ADR-0030), read from their own recorded matches. Pure and local: matches never leave the device.
 *
 * A matchup is the triple (deck, format, opponent archetype); a past match counts only when all
 * three agree:
 *  - its deck is one of `deckIds` (the same deck: the same deck on the game client however much it
 *    was edited, or for a deck the client never named its copies with the same cards; never other
 *    decks of its archetype, `sameDeckIds`);
 *  - its format is `format` (an unknown format, 'other', never matches);
 *  - its opponent archetype (the one the player set, else a confident estimate) is `archetypeId`.
 * The plan is the player's latest real choice: the last game, in the most recent such match, whose
 * sideboarding changed the deck (keeping the deck as it was is no choice). A new choice replaces the
 * plan as soon as its match is saved. Each swap also says in how many of the matchup's recorded
 * matches the player made it.
 *
 * The plan fits the deck as it is now (`deck`): a card brought in must still be in its sideboard, a
 * card taken out still in its main deck, at most as many copies as are there (a deck edited since
 * keeps its memory, ADR-0030). Nothing left ⇒ no plan.
 */
export const MAX_LEARNED_SWAPS = 15;

export interface LearnedSwap {
  readonly name: string;
  readonly count: number;
  /** In how many of the matchup's recorded matches the player made this swap. */
  readonly matches: number;
}

export interface LearnedPlan {
  /** Recorded matches in the matchup (with real sideboarding). */
  readonly matches: number;
  /** When the plan's choice was made: its match's end (a match in progress: the choice itself). */
  readonly at: string;
  readonly in: readonly LearnedSwap[];
  readonly out: readonly LearnedSwap[];
}

export interface LearningScope {
  /** The ids that are "this deck" (`sameDeckIds`). */
  readonly deckIds: ReadonlySet<string>;
  /** The deck's lists now; an empty (unknown) list does not filter its side. */
  readonly deck?: { readonly mainboard: readonly CardEntry[]; readonly sideboard: readonly CardEntry[] };
  readonly format: Format;
  readonly archetypeId: string;
  /** The opponent archetype of a past match: the one the player set, else an estimate (or undefined). */
  readonly archetypeOf: (match: Match) => string | undefined;
}

const changed = (plan: SideboardPlan | undefined): plan is SideboardPlan =>
  plan !== undefined && plan.in.length + plan.out.length > 0;

/** The match's last real sideboarding choice, if any. */
const lastChoice = (match: Match): SideboardPlan | undefined =>
  match.games.filter((g) => g.number >= 2 && changed(g.sideboardPlan)).sort((a, b) => b.number - a.number)[0]
    ?.sideboardPlan;

/** Copies of `name` in `entries`, by any face (`Fire // Ice` is `Fire`). */
const copiesIn = (entries: readonly CardEntry[], name: string): number => {
  const keys = new Set(cardFaceKeys(name));
  return entries.reduce((n, e) => (cardFaceKeys(e.name).some((k) => keys.has(k)) ? n + e.count : n), 0);
};

const madeIn = (match: Match, side: 'in' | 'out', key: string) =>
  match.games.some((g) => g.number >= 2 && g.sideboardPlan?.[side].some((e) => cardKey(e.name) === key));

export const learnSideboardPlan = (matches: readonly Match[], scope: LearningScope): LearnedPlan | null => {
  if (scope.format === 'other') return null;
  const relevant = matches
    .filter(
      (m) =>
        m.deckId !== undefined &&
        scope.deckIds.has(m.deckId) &&
        m.format === scope.format &&
        lastChoice(m) !== undefined,
    )
    // Last: it may run the classifier on the match's cards.
    .filter((m) => scope.archetypeOf(m) === scope.archetypeId)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt) || a.id.localeCompare(b.id));
  const latest = relevant[0];
  const plan = latest && lastChoice(latest);
  if (!latest || !plan) return null;

  const swaps = (entries: readonly CardEntry[], side: 'in' | 'out'): LearnedSwap[] => {
    const pool = side === 'in' ? scope.deck?.sideboard : scope.deck?.mainboard;
    return entries
      .map(({ name, count }) => ({
        name,
        count: pool?.length ? Math.min(count, copiesIn(pool, name)) : count,
      }))
      .filter((e) => e.count > 0)
      .map(({ name, count }) => {
        const key = cardKey(name);
        return { name, count, matches: relevant.filter((m) => madeIn(m, side, key)).length };
      })
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, MAX_LEARNED_SWAPS);
  };
  const plannedIn = swaps(plan.in, 'in');
  const plannedOut = swaps(plan.out, 'out');
  if (plannedIn.length + plannedOut.length === 0) return null;
  return { matches: relevant.length, at: latest.endedAt ?? latest.startedAt, in: plannedIn, out: plannedOut };
};
