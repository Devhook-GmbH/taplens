import {
  type ArchetypeEstimator,
  type EstimateOptions,
  libraryDrawOdds,
  type SideboardGuide,
} from '@taplens/shared';
import type { LibraryView } from '@taplens/shared/endstep/own-library';
import type { GameSnapshot } from '@taplens/shared/endstep/tracker';
import type { OverlayViewModel } from '@taplens/ui';

const countCards = (names: readonly string[]) => {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count }));
};

/** Candidates restricted to the detected format; unknown ⇒ every format of the catalogue. */
export const estimateScope = (game: Pick<GameSnapshot, 'format'> | null): EstimateOptions =>
  game?.format && game.format !== 'other' ? { format: game.format } : {};

/** Pure mapping from domain state to what the overlay renders (presentation model). */
export const toOverlayViewModel = (
  game: GameSnapshot | null,
  estimator: ArchetypeEstimator,
  /** The viewer's library (ADR-0016): exact odds only, otherwise the reason there are none. */
  library: LibraryView = { status: 'unavailable', reason: 'no-deck' },
  /** The player's guide for the estimated matchup; shown from game 2 or between games only. */
  guide?: { archetypeName: string; guide: SideboardGuide } | null,
): OverlayViewModel => {
  if (!game) return { status: 'idle', opponentCards: [], archetypes: [], draws: [] };
  // Odds come from the cards that can be drawn next (`pool`): London-mulligan bottoms are in the
  // library (its size) but not among the next draws.
  const exact = library.status === 'exact';
  return {
    status: 'in-game',
    gameNumber: game.gameNumber,
    onThePlay: game.onThePlay,
    ...(game.phase === 'between' ? { between: true } : {}),
    ...(guide && (game.phase === 'between' || game.gameNumber >= 2)
      ? {
          sideboard: {
            archetype: guide.archetypeName,
            in: guide.guide.plan.in,
            out: guide.guide.plan.out,
            notes: guide.guide.notes,
          },
        }
      : {}),
    ...(exact ? { librarySize: library.librarySize } : { drawsUnavailable: library.reason }),
    opponentCards: countCards(game.opponentCards),
    archetypes: estimator
      .estimate(game.opponentCards, 3, estimateScope(game))
      .map(({ archetypeId, name, confidence }) => ({ id: archetypeId, name, confidence })),
    draws: (exact ? libraryDrawOdds(new Map(library.pool)) : [])
      .slice(0, 8)
      .map(({ card, copiesLeft, nextDraw }) => ({ card, copiesLeft, nextDraw })),
  };
};
