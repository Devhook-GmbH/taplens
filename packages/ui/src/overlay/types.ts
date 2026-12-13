export type OverlayStatus = 'idle' | 'in-game' | 'between-games';

export interface OverlayViewModel {
  readonly status: OverlayStatus;
  readonly gameNumber?: number;
  readonly onThePlay?: boolean;
  readonly opponentCards: ReadonlyArray<{ readonly name: string; readonly count: number }>;
  readonly archetypes: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly confidence: number;
  }>;
  readonly draws: ReadonlyArray<{
    readonly card: string;
    readonly copiesLeft: number;
    readonly nextDraw: number;
  }>;
  readonly librarySize?: number;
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

export type OverlayTab = 'opponent' | 'draws';
