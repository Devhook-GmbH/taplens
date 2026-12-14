import {
  type ArchetypeEstimator,
  type EstimateOptions,
  libraryDrawOdds,
  type SideboardGuide,
} from '@taplens/shared';
import type { LibraryView } from '@taplens/shared/endstep/own-library';
import type { GameSnapshot, SpectatedGame } from '@taplens/shared/endstep/tracker';
import type { OverlayViewModel } from '@taplens/ui';

const countCards = (names: readonly string[]) => {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count }));
};

/** Candidates restricted to the detected format; unknown ⇒ every format of the catalogue. */
export const estimateScope = (game: Pick<GameSnapshot, 'format'> | null): EstimateOptions =>
  game?.format && game.format !== 'other' ? { format: game.format } : {};

/** What the overlay knows besides the game: active deck, the player's archetype correction. */
export interface OverlayExtras {
  /** The active deck (name, main-deck size), or null without one. */
  readonly deck?: { readonly name: string; readonly size: number } | null;
  /** The archetype the player set by hand for this match (wins over the estimate). */
  readonly override?: { readonly id: string; readonly name: string } | null;
  /** Archetypes offered to correct the estimate (the detected format's, or every format's). */
  readonly options?: ReadonlyArray<{ readonly id: string; readonly name: string }>;
}

/** Pure mapping from domain state to what the overlay renders (presentation model). */
export const toOverlayViewModel = (
  game: GameSnapshot | null,
  estimator: ArchetypeEstimator,
  /** The viewer's library (ADR-0016): exact odds only, otherwise the reason there are none. */
  library: LibraryView = { status: 'unavailable', reason: 'no-deck' },
  /** The player's guide for the estimated matchup; shown from game 2 or between games only. */
  guide?: { archetypeName: string; guide: SideboardGuide } | null,
  extras: OverlayExtras = {},
): OverlayViewModel => {
  if (!game) return { status: 'idle', opponentCards: [], archetypes: [], draws: [] };
  const { deck, override, options } = extras;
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
    ...(deck ? { deckName: deck.name } : {}),
    ...(game.format ? { format: game.format } : {}),
    ...(exact ? { librarySize: library.librarySize } : { drawsUnavailable: library.reason }),
    // Cards out of the library = opening hand + draws (mulligan bottoms are back in the library).
    ...(exact && deck && deck.size >= library.librarySize
      ? { cardsDrawn: deck.size - library.librarySize }
      : {}),
    ...(override ? { archetypeOverride: { id: override.id, name: override.name } } : {}),
    ...(options && options.length > 0 ? { archetypeOptions: options } : {}),
    opponentCards: countCards(game.opponentCards),
    archetypes: estimator
      .estimate(game.opponentCards, 3, estimateScope(game))
      .map(({ archetypeId, name, confidence }) => ({ id: archetypeId, name, confidence })),
    // Every card that can still be drawn: the column scrolls, nothing is hidden.
    draws: (exact ? libraryDrawOdds(new Map(library.pool)) : []).map(({ card, copiesLeft, nextDraw }) => ({
      card,
      copiesLeft,
      nextDraw,
    })),
  };
};

/**
 * Spectator mode (the viewer watches someone else's game): never recorded, no draw odds, no
 * estimate or plan — only each player's public cards of the current game. Both players of a
 * two-seat game always get a column, even before their first card.
 */
export const toSpectatorViewModel = (spectated: SpectatedGame): OverlayViewModel => {
  const bySeat = new Map(spectated.seats.map(({ seat, cards }) => [Number(seat), cards]));
  const lastSeat = Math.max(1, ...bySeat.keys());
  const players = Array.from({ length: lastSeat + 1 }, (_, seat) => ({
    number: seat + 1,
    cards: countCards(bySeat.get(seat) ?? []),
  }));
  const base = { opponentCards: [], archetypes: [], draws: [], spectator: { players } } as const;
  if (spectated.phase === 'waiting') return { status: 'idle', ...base };
  return {
    status: 'in-game',
    gameNumber: spectated.gameNumber,
    ...(spectated.phase === 'between' ? { between: true } : {}),
    ...base,
  };
};
