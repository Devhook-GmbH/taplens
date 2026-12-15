import { cardKey } from '../metagame/card-key.ts';
import type { Match } from '../schemas/match.ts';

/**
 * The player's usual sideboarding in a matchup, learnt from their own recorded matches (ADR-0025).
 * Pure and local: the matches never leave the device.
 *
 * Input: the player's matches with one deck (or deck family) against one opponent archetype. Only
 * matches whose real sideboarding was recorded (a `sideboardPlan` on a game ≥ 2) count, most recent
 * first, at most `limit` of them. In each match a card counts once, by its largest move over the
 * games after game 1 (a card brought in for game 2 and kept for game 3 is one "+"). A swap is
 * recommended when it happened in at least half of those matches; its number of copies is the one
 * used most often (the larger on a tie).
 */
export const LEARNING_LIMIT = 5;

export interface LearnedSwap {
  readonly name: string;
  readonly count: number;
  /** In how many of the matches considered the player made this swap. */
  readonly matches: number;
}

export interface LearnedPlan {
  /** Matches with recorded sideboarding the plan was learnt from. */
  readonly matches: number;
  readonly in: readonly LearnedSwap[];
  readonly out: readonly LearnedSwap[];
}

export interface LearningScope {
  /** Decks counted as "this deck" (the deck, or every deck of its family). */
  readonly deckIds: ReadonlySet<string>;
  readonly archetypeId: string;
  /** The opponent archetype of a past match: the one confirmed, else an estimate (or undefined). */
  readonly archetypeOf: (match: Match) => string | undefined;
  readonly limit?: number;
}

const sided = (match: Match) => match.games.some((g) => g.number >= 2 && g.sideboardPlan);

export const learnSideboardPlan = (matches: readonly Match[], scope: LearningScope): LearnedPlan | null => {
  const relevant = matches
    .filter((m) => m.deckId !== undefined && scope.deckIds.has(m.deckId) && sided(m))
    .filter((m) => scope.archetypeOf(m) === scope.archetypeId)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, Math.max(1, scope.limit ?? LEARNING_LIMIT));
  if (relevant.length === 0) return null;

  // key ("+name" / "-name") → display name, matches, copies → matches.
  const moves = new Map<string, { name: string; dir: 1 | -1; times: number; qty: Map<number, number> }>();
  for (const match of relevant) {
    const net = new Map<string, { name: string; delta: number }>();
    for (const game of match.games) {
      if (game.number < 2 || !game.sideboardPlan) continue;
      const each = (entries: readonly { name: string; count: number }[], sign: 1 | -1) => {
        for (const { name, count } of entries) {
          const key = cardKey(name);
          const current = net.get(key);
          if (!current || count > Math.abs(current.delta))
            net.set(key, { name: current?.name ?? name, delta: sign * count });
        }
      };
      each(game.sideboardPlan.in, 1);
      each(game.sideboardPlan.out, -1);
    }
    for (const [key, { name, delta }] of net) {
      const dir = delta > 0 ? 1 : -1;
      const id = `${dir > 0 ? '+' : '-'}${key}`;
      const move = moves.get(id) ?? { name, dir, times: 0, qty: new Map<number, number>() };
      move.times++;
      move.qty.set(Math.abs(delta), (move.qty.get(Math.abs(delta)) ?? 0) + 1);
      moves.set(id, move);
    }
  }

  const needed = Math.ceil(relevant.length / 2);
  const side = (dir: 1 | -1): LearnedSwap[] =>
    [...moves.values()]
      .filter((m) => m.dir === dir && m.times >= needed)
      .map((m) => ({
        name: m.name,
        matches: m.times,
        count: [...m.qty].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 1,
      }))
      .sort((a, b) => b.matches - a.matches || b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 15);
  const plan = { matches: relevant.length, in: side(1), out: side(-1) };
  return plan.in.length + plan.out.length > 0 ? plan : null;
};
