import {
  type ArchetypeEstimator,
  cardKey,
  type EstimateOptions,
  type LearnedPlan,
  libraryDrawOdds,
  type SideboardGuide,
} from '@taplens/shared';
import type { LibraryView } from '@taplens/shared/endstep/own-library';
import type { GameSnapshot, SpectatedGame } from '@taplens/shared/endstep/tracker';
import type { DeckRow, OverlayViewModel } from '@taplens/ui';
import type { OwnDeckState } from '../tracking/endstep-tracking';

/** Estimates below this are not shown (except the top one). */
const MIN_SHOWN_CONFIDENCE = 0.01;

const countCards = (names: readonly string[]) => {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count }));
};

/**
 * Candidates restricted to the detected format; unknown ⇒ every format of the catalogue. The
 * opponent's commanders, once seen, name the deck (ADR-0046).
 */
export const estimateScope = (
  game: Pick<GameSnapshot, 'format' | 'opponentCommanders'> | null,
): EstimateOptions => ({
  ...(game?.format && game.format !== 'other' ? { format: game.format } : {}),
  ...(game?.opponentCommanders ? { commanders: game.opponentCommanders } : {}),
});

/** What the overlay knows besides the game. */
export interface OverlayExtras {
  /** The player's deck (client list, popup pick or recognised), or null without one. */
  readonly deck?: OwnDeckState | null;
  /**
   * Which archetypes may be estimated (live scope, ADR-0025): one established format, or the
   * formats card legality still allows. Default: the tracker's format (estimateScope).
   */
  readonly scope?: EstimateOptions;
  /** The archetype the player set by hand for this match (wins over the estimate). */
  readonly override?: { readonly id: string; readonly name: string } | null;
  /** Archetypes offered to correct the estimate (the detected format's, or every format's). */
  readonly options?: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  /**
   * Once the opponent archetype is known (game 2+ or between games): the player's guide and learnt
   * swaps for the matchup, null when they have none yet. Absent = archetype not known.
   */
  readonly sideboard?: {
    readonly archetype: string;
    readonly guide: SideboardGuide | null;
    readonly learned: LearnedPlan | null;
  } | null;
  /** Is this card of the player's a land, as learnt in play (landLookup, ADR-0062)? */
  readonly isLand?: (name: string) => boolean | undefined;
  /** The record against this opponent from earlier matches (ADR-0063), null when never met. */
  readonly headToHead?: RivalryView | null;
}

/** The record against the opponent, as the background answers it (ADR-0063). */
export interface RivalryView {
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly lastArchetype?: string | undefined;
}

/** "2–1", or "2–1–1" with draws: as players say it. */
const record = (r: RivalryView) =>
  r.draws > 0 ? `${r.wins}–${r.losses}–${r.draws}` : `${r.wins}–${r.losses}`;

/** The chance the next draw is a land: only when every card left in the library is known (ADR-0062). */
const landOdds = (library: LibraryView, isLand: OverlayExtras['isLand']): number | undefined => {
  if (!isLand || library.status === 'unavailable' || library.librarySize <= 0) return undefined;
  let lands = 0;
  for (const [name, copies] of library.pool) {
    if (copies <= 0) continue;
    const land = isLand(name);
    if (land === undefined) return undefined;
    if (land) lands += copies;
  }
  return lands / library.librarySize;
};

/**
 * One row per card of the main deck, in a stable order (most copies, then name): copies left and,
 * with exact or approximate odds, the chance of being the next draw. Without odds, copies left =
 * copies in the list minus the player's own copies seen outside the library this game.
 */
const deckRows = (
  deck: OwnDeckState,
  game: GameSnapshot,
  library: LibraryView,
): { rows: DeckRow[]; total: number; librarySize?: number } => {
  const total = deck.mainboard.reduce((n, e) => n + e.count, 0);
  const odds =
    library.status !== 'unavailable'
      ? new Map(libraryDrawOdds(new Map(library.pool)).map((o) => [cardKey(o.card), o] as const))
      : null;
  const outside = new Map<string, number>();
  for (const { name, count } of game.ownCards)
    outside.set(cardKey(name), (outside.get(cardKey(name)) ?? 0) + count);
  let seen = 0;
  const rows = [...deck.mainboard]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .map(({ name, count }): DeckRow => {
      const key = cardKey(name);
      const out = Math.min(count, outside.get(key) ?? 0);
      seen += out;
      if (odds) {
        const o = odds.get(key);
        return {
          card: name,
          total: count,
          left: Math.min(count, o?.copiesLeft ?? 0),
          nextDraw: o?.nextDraw ?? 0,
        };
      }
      return { card: name, total: count, left: count - out };
    });
  const librarySize =
    library.status !== 'unavailable'
      ? library.librarySize
      : game.ownCards.length > 0
        ? total - seen
        : undefined;
  return { rows, total, ...(librarySize === undefined ? {} : { librarySize }) };
};

/** Pure mapping from domain state to what the overlay renders (presentation model). */
export const toOverlayViewModel = (
  game: GameSnapshot | null,
  estimator: ArchetypeEstimator,
  /** The player's library (ADR-0016): exact or approximate odds, otherwise why there are none. */
  library: LibraryView = { status: 'unavailable', reason: 'no-deck' },
  extras: OverlayExtras = {},
): OverlayViewModel => {
  if (!game) return { status: 'idle', opponentCards: [], archetypes: [] };
  const { deck, override, options, sideboard } = extras;
  const scope = extras.scope ?? estimateScope(game);
  // Runners-up under 1 % say nothing (zero clutter); the top estimate always stays.
  const estimates = estimator
    .estimate(game.opponentCards, 3, scope)
    .filter((e, i) => i === 0 || e.confidence >= MIN_SHOWN_CONFIDENCE);
  const [top] = estimates;
  const signature = new Set((override ? [] : (top?.matchedCards ?? [])).map(cardKey));
  const revealed = new Set((game.opponentRevealed ?? []).map(cardKey));
  const earlier = new Map((game.opponentEarlier ?? []).map((c) => [cardKey(c.name), c.games] as const));
  // Copies (ADR-0034): the most distinct instances seen in one game of the match; absent = 1.
  const copies = new Map((game.opponentCopies ?? []).map((c) => [cardKey(c.name), c.count] as const));
  const format = scope.format ?? (game.format && game.format !== 'other' ? game.format : undefined);
  const between = game.phase === 'between' || game.gameNumber >= 2;
  const swaps = game.swaps && game.swaps.game >= 2 ? game.swaps : undefined;
  const saved = Boolean(sideboard?.guide || sideboard?.learned);
  // Between games the plan is always there once the archetype is known (even empty, so the player
  // sees their swaps are tracked); in game 2+ only with something to show (zero clutter).
  const plan =
    sideboard && between && (saved || swaps || game.phase === 'between')
      ? {
          sideboard: {
            archetype: sideboard.archetype,
            ...(saved ? {} : { empty: true }),
            ...(swaps
              ? {
                  thisMatch: {
                    game: swaps.game,
                    in: swaps.in.map(({ name, count }) => ({ name, count })),
                    out: swaps.out.map(({ name, count }) => ({ name, count })),
                  },
                }
              : {}),
            ...(sideboard.guide
              ? {
                  guide: {
                    in: sideboard.guide.plan.in,
                    out: sideboard.guide.plan.out,
                    notes: sideboard.guide.notes,
                  },
                }
              : {}),
            ...(sideboard.learned
              ? {
                  learned: {
                    matches: sideboard.learned.matches,
                    in: sideboard.learned.in.map(({ name, count }) => ({ name, count })),
                    out: sideboard.learned.out.map(({ name, count }) => ({ name, count })),
                  },
                }
              : {}),
          },
        }
      : {};
  const own = deck && deck.mainboard.length > 0 ? deckRows(deck, game, library) : null;
  const lands = own ? landOdds(library, extras.isLand) : undefined;
  return {
    status: 'in-game',
    gameNumber: game.gameNumber,
    onThePlay: game.onThePlay,
    ...(game.phase === 'between' ? { between: true } : {}),
    ...plan,
    ...(own && deck
      ? {
          deck: {
            ...(deck.name ? { name: deck.name } : {}),
            // A revision (+X/−Y) stays in the dashboard: no badge for it during a game.
            ...(deck.badge && deck.badge.kind !== 'revision' ? { badge: { kind: deck.badge.kind } } : {}),
            ...own,
            ...(lands === undefined ? {} : { landOdds: lands }),
          },
        }
      : { ownCards: game.ownCards.map(({ name, count }) => ({ name, count })) }),
    ...(format ? { format } : {}),
    ...(library.status === 'unavailable'
      ? { drawsUnavailable: library.reason }
      : library.status === 'approximate'
        ? { orderPartlyKnown: true }
        : {}),
    ...(override ? { archetypeOverride: { id: override.id, name: override.name } } : {}),
    ...(extras.headToHead
      ? {
          headToHead: {
            record: record(extras.headToHead),
            ...(extras.headToHead.lastArchetype ? { lastArchetype: extras.headToHead.lastArchetype } : {}),
          },
        }
      : {}),
    ...(options && options.length > 0 ? { archetypeOptions: options } : {}),
    opponentCards: countCards(game.opponentCards).map((c) => ({
      ...c,
      count: copies.get(cardKey(c.name)) ?? c.count,
      ...(signature.has(cardKey(c.name)) ? { signature: true } : {}),
      ...(revealed.has(cardKey(c.name)) ? { revealed: true } : {}),
      ...(earlier.has(cardKey(c.name)) ? { earlier: [...(earlier.get(cardKey(c.name)) ?? [])] } : {}),
    })),
    archetypes: estimates.map(({ archetypeId, name, confidence }) => ({ id: archetypeId, name, confidence })),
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
  const base = { opponentCards: [], archetypes: [], spectator: { players } } as const;
  if (spectated.phase === 'waiting') return { status: 'idle', ...base };
  return {
    status: 'in-game',
    gameNumber: spectated.gameNumber,
    ...(spectated.phase === 'between' ? { between: true } : {}),
    ...base,
  };
};
