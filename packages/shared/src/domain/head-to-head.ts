import type { Match } from '../schemas/match.ts';

/** The player's record against one opponent (ADR-0063), from this device's matches only. */
export interface HeadToHead {
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  /** The latest finished match against them (their deck then, when known). */
  readonly last?: Pick<Match, 'startedAt' | 'opponentArchetypeId' | 'deckId'> | undefined;
}

/**
 * Finished matches against the opponent whose keyed fingerprint is `opponentKey`, but `excludeId`
 * (the match being shown); null when there is none. Only fingerprints are compared: never a name.
 */
export const headToHead = (
  matches: readonly Match[],
  opponentKey: string,
  excludeId?: string,
): HeadToHead | null => {
  const met = matches
    .filter((m) => m.opponentKey === opponentKey && m.id !== excludeId && m.result)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const [last] = met;
  if (!last) return null;
  return {
    wins: met.filter((m) => m.result === 'win').length,
    losses: met.filter((m) => m.result === 'loss').length,
    draws: met.filter((m) => m.result === 'draw').length,
    last: {
      startedAt: last.startedAt,
      ...(last.opponentArchetypeId ? { opponentArchetypeId: last.opponentArchetypeId } : {}),
      ...(last.deckId ? { deckId: last.deckId } : {}),
    },
  };
};
