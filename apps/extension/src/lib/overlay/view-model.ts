import { type ArchetypeEstimator, libraryDrawOdds } from '@taplens/shared';
import type { GameSnapshot } from '@taplens/shared/endstep/tracker';
import type { OverlayViewModel } from '@taplens/ui';

const countCards = (names: readonly string[]) => {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count }));
};

/** Pure mapping from domain state to what the overlay renders (presentation model). */
export const toOverlayViewModel = (
  game: GameSnapshot | null,
  estimator: ArchetypeEstimator,
  library: ReadonlyMap<string, number> = new Map(),
): OverlayViewModel => {
  if (!game) return { status: 'idle', opponentCards: [], archetypes: [], draws: [] };
  const librarySize = [...library.values()].reduce((sum, n) => sum + n, 0);
  return {
    status: 'in-game',
    gameNumber: game.gameNumber,
    onThePlay: game.onThePlay,
    librarySize,
    opponentCards: countCards(game.opponentCards),
    archetypes: estimator
      .estimate(game.opponentCards)
      .map(({ archetypeId, name, confidence }) => ({ id: archetypeId, name, confidence })),
    draws: libraryDrawOdds(library)
      .slice(0, 8)
      .map(({ card, copiesLeft, nextDraw }) => ({ card, copiesLeft, nextDraw })),
  };
};
