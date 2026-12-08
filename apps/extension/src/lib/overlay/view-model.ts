import { type ArchetypeEstimator, libraryDrawOdds } from '@taplens/shared';
import type { OverlayViewModel } from '@taplens/ui';
import type { DetectorState } from '../detection/match-detector';

const countCards = (names: readonly string[]) => {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count }));
};

/** Pure mapping from domain state to what the overlay renders (presentation model). */
export const toOverlayViewModel = (
  state: DetectorState,
  estimator: ArchetypeEstimator,
  library: ReadonlyMap<string, number> = new Map(),
  game?: { number: number; onThePlay: boolean },
): OverlayViewModel => {
  if (state.kind !== 'in-game') return { status: 'idle', opponentCards: [], archetypes: [], draws: [] };
  const librarySize = [...library.values()].reduce((sum, n) => sum + n, 0);
  return {
    status: 'in-game',
    ...(game ? { gameNumber: game.number, onThePlay: game.onThePlay } : {}),
    librarySize,
    opponentCards: countCards(state.opponentCards),
    archetypes: estimator
      .estimate(state.opponentCards)
      .map(({ archetypeId, name, confidence }) => ({ id: archetypeId, name, confidence })),
    draws: libraryDrawOdds(library)
      .slice(0, 8)
      .map(({ card, copiesLeft, nextDraw }) => ({ card, copiesLeft, nextDraw })),
  };
};
