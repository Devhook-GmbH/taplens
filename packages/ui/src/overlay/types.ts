export type OverlayStatus = 'idle' | 'in-game' | 'between-games';

/** Why exact draw odds are not shown (ADR-0016): the overlay explains it in one line. */
export type DrawsUnavailableReason =
  | 'no-deck'
  | 'not-game-one'
  | 'attached-late'
  | 'deck-mismatch'
  | 'waiting';

/**
 * How the list played relates to the saved deck (ADR-0025). A revision (+X/−Y) is not shown during
 * a game (zero clutter): its history and win rate live in the dashboard's deck view.
 */
export type DeckBadge = { readonly kind: 'exact' } | { readonly kind: 'synced' };

/** One card of the player's main deck: copies left in the library, of the copies in the list. */
export interface DeckRow {
  readonly card: string;
  readonly total: number;
  readonly left: number;
  /** Chance it is the next card drawn; with exact or approximate odds (ADR-0016). */
  readonly nextDraw?: number;
}

export interface OverlayViewModel {
  readonly status: OverlayStatus;
  readonly gameNumber?: number;
  readonly onThePlay?: boolean;
  /**
   * The player's deck (left column): one row per card, in a stable order (most copies first, then
   * by name), so rows never jump during play. Absent = no list known yet (see `ownCards`).
   */
  readonly deck?: {
    /** Absent while the list the game client showed is being matched with the saved decks. */
    readonly name?: string;
    readonly badge?: DeckBadge;
    /** Cards left in the library, when known. */
    readonly librarySize?: number;
    /**
     * Chance the next draw is a land (ADR-0062): only with draw odds and once every card left in the
     * library is known as land or not (never a guess).
     */
    readonly landOdds?: number;
    /** Cards in the main deck. */
    readonly total: number;
    readonly rows: readonly DeckRow[];
  };
  /**
   * The player's record against this opponent from earlier matches (ADR-0063, this device only), and
   * the deck they played last time when known. Absent = never met (or not known yet).
   */
  readonly headToHead?: { readonly record: string; readonly lastArchetype?: string };
  /** Without a deck list: the player's own cards drawn and played this game (copies). */
  readonly ownCards?: ReadonlyArray<{ readonly name: string; readonly count: number }>;
  /** Detected match format (`FormatName`); absent or 'other' = not detected yet. */
  readonly format?: string;
  /**
   * Opponent cards seen across the match, played or revealed; `signature` = characteristic of the
   * likely archetype, `revealed` = only revealed (from a hand or library) so far, not played,
   * `earlier` = not seen in the current game, only in these earlier games of the match.
   */
  readonly opponentCards: ReadonlyArray<{
    readonly name: string;
    readonly count: number;
    readonly signature?: boolean;
    readonly revealed?: boolean;
    readonly earlier?: readonly number[];
  }>;
  readonly archetypes: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly confidence: number;
  }>;
  /** Archetypes the player can pick to correct the estimate (detected format, or every format). */
  readonly archetypeOptions?: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  /** The archetype the player set by hand for this match; it wins over the estimate. */
  readonly archetypeOverride?: { readonly id: string; readonly name: string };
  /** Set when there are no draw odds to show, with the reason. */
  readonly drawsUnavailable?: DrawsUnavailableReason;
  /** The library's order is partly known (scry, bottom, reveal): odds shown as approximate (~). */
  readonly orderPartlyKnown?: boolean;
  /** After a match: ask the player which archetype the opponent played (top estimates). */
  readonly confirm?: {
    readonly options: ReadonlyArray<{
      readonly id: string;
      readonly name: string;
      /** Absent for an archetype the player set by hand (no estimate to show). */
      readonly confidence?: number;
    }>;
    /**
     * Every other archetype of the match format, for a picker under the estimates: the question is
     * asked (and the collapsed overlay opens) even when no card the opponent showed was recognised.
     */
    readonly more?: ReadonlyArray<{ readonly id: string; readonly name: string }>;
    /** Prefills the deck-name field: the opponent's commander(s) no listed archetype has (ADR-0046). */
    readonly suggestedName?: string;
  };
  /**
   * The post-match answer was just saved: a short confirmation replaces the question before the
   * overlay folds back. `id` = the archetype chosen (`other` for "Other"), `name` = its display name.
   */
  readonly confirmed?: { readonly id: string; readonly name: string };
  /**
   * Spectator mode: the viewer is watching someone else's game. It is never recorded and there are
   * no draw odds (no library of their own): only the public cards of each player, for this game.
   */
  readonly spectator?: {
    readonly players: ReadonlyArray<{
      /** 1-based player number (seat order). */
      readonly number: number;
      readonly cards: ReadonlyArray<{ readonly name: string; readonly count: number }>;
    }>;
  };
  /** Between games of a match (the next game has not started yet). */
  readonly between?: boolean;
  /**
   * Between games, the opponent's archetype is not known well enough to look up a plan: the player is
   * told to set it (the picker in the opponent column), and the plan follows.
   */
  readonly pickArchetype?: boolean;
  /**
   * Between games of a match (and during game 2+): the player's sideboard plan for the matchup —
   * their swaps in this match, their saved guide, their latest swaps in the matchup (deck, format,
   * archetype) from their past matches. Between games it is always there once the archetype is
   * known: without any of them, it says so (`empty`).
   */
  readonly sideboard?: {
    readonly archetype: string;
    /** No guide and no past swaps for the matchup yet (this match's swaps are saved with it). */
    readonly empty?: boolean;
    /** This match: the main deck chosen for game `game`, as swaps from game 1's (empty = kept). */
    readonly thisMatch?: {
      readonly game: number;
      readonly in: ReadonlyArray<{ readonly name: string; readonly count: number }>;
      readonly out: ReadonlyArray<{ readonly name: string; readonly count: number }>;
    };
    readonly guide?: {
      readonly in: ReadonlyArray<{ readonly name: string; readonly count: number }>;
      readonly out: ReadonlyArray<{ readonly name: string; readonly count: number }>;
      readonly notes: string;
    };
    readonly learned?: {
      /** Recorded matches in the matchup. */
      readonly matches: number;
      readonly in: ReadonlyArray<{ readonly name: string; readonly count: number }>;
      readonly out: ReadonlyArray<{ readonly name: string; readonly count: number }>;
    };
  };
}
