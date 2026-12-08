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
}

export type OverlayTab = 'opponent' | 'draws';
