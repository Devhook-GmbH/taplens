export type OverlayStatus = 'idle' | 'in-game' | 'between-games';

/** Why exact draw odds are not shown (ADR-0016): the overlay explains it in one line. */
export type DrawsUnavailableReason =
  | 'no-deck'
  | 'not-game-one'
  | 'attached-late'
  | 'deck-mismatch'
  | 'order-known'
  | 'waiting';

export interface OverlayViewModel {
  readonly status: OverlayStatus;
  readonly gameNumber?: number;
  readonly onThePlay?: boolean;
  /** Name of the player's active deck (left column), when one is selected. */
  readonly deckName?: string;
  /** Own cards that left the library this game (opening hand + draws); only with exact odds. */
  readonly cardsDrawn?: number;
  /** Detected match format (`FormatName`); absent or 'other' = not detected yet. */
  readonly format?: string;
  readonly opponentCards: ReadonlyArray<{ readonly name: string; readonly count: number }>;
  readonly archetypes: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly confidence: number;
  }>;
  /** Archetypes the player can pick to correct the estimate (detected format, or every format). */
  readonly archetypeOptions?: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  /** The archetype the player set by hand for this match; it wins over the estimate. */
  readonly archetypeOverride?: { readonly id: string; readonly name: string };
  readonly draws: ReadonlyArray<{
    readonly card: string;
    readonly copiesLeft: number;
    readonly nextDraw: number;
  }>;
  readonly librarySize?: number;
  /** Set when there are no exact draw odds to show, with the reason. */
  readonly drawsUnavailable?: DrawsUnavailableReason;
  /** After a match: ask the player which archetype the opponent played (top estimates). */
  readonly confirm?: {
    readonly options: ReadonlyArray<{
      readonly id: string;
      readonly name: string;
      /** Absent for an archetype the player set by hand (no estimate to show). */
      readonly confidence?: number;
    }>;
  };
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
  /** The player's own sideboard plan for the estimated matchup (from game 2 / between games). */
  readonly sideboard?: {
    readonly archetype: string;
    readonly in: ReadonlyArray<{ readonly name: string; readonly count: number }>;
    readonly out: ReadonlyArray<{ readonly name: string; readonly count: number }>;
    readonly notes: string;
  };
}
