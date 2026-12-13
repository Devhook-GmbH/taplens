import type { GameResult, Match } from '../schemas/match.ts';

export interface Record {
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  /** Win rate over decided results (draws excluded); `null` when there is no data. */
  readonly winRate: number | null;
}

const emptyRecord = (): { wins: number; losses: number; draws: number } => ({ wins: 0, losses: 0, draws: 0 });

const finalize = (r: { wins: number; losses: number; draws: number }): Record => {
  const decided = r.wins + r.losses;
  return { ...r, winRate: decided === 0 ? null : r.wins / decided };
};

const tally = (r: { wins: number; losses: number; draws: number }, result: GameResult): void => {
  if (result === 'win') r.wins++;
  else if (result === 'loss') r.losses++;
  else r.draws++;
};

export interface PerformanceSummary {
  readonly matches: Record;
  readonly byDeck: ReadonlyMap<string, Record>;
  readonly byOpponentArchetype: ReadonlyMap<string, Record>;
  readonly byFormat: ReadonlyMap<string, Record>;
  /** Game-level split: on the play vs on the draw. */
  readonly onThePlay: Record;
  readonly onTheDraw: Record;
}

const UNASSIGNED = 'unassigned';

export const summarizePerformance = (matches: readonly Match[]): PerformanceSummary => {
  const total = emptyRecord();
  const play = emptyRecord();
  const draw = emptyRecord();
  const byDeck = new Map<string, ReturnType<typeof emptyRecord>>();
  const byArchetype = new Map<string, ReturnType<typeof emptyRecord>>();
  const byFormat = new Map<string, ReturnType<typeof emptyRecord>>();

  const bucket = (map: Map<string, ReturnType<typeof emptyRecord>>, key: string) => {
    let record = map.get(key);
    if (!record) {
      record = emptyRecord();
      map.set(key, record);
    }
    return record;
  };

  for (const match of matches) {
    for (const game of match.games) {
      if (game.result) tally(game.onThePlay ? play : draw, game.result);
    }
    if (!match.result) continue;
    tally(total, match.result);
    tally(bucket(byDeck, match.deckId ?? UNASSIGNED), match.result);
    tally(bucket(byArchetype, match.opponentArchetypeId ?? UNASSIGNED), match.result);
    tally(bucket(byFormat, match.format), match.result);
  }

  const finalizeMap = (map: Map<string, ReturnType<typeof emptyRecord>>) =>
    new Map([...map].map(([key, record]) => [key, finalize(record)] as const));

  return {
    matches: finalize(total),
    byDeck: finalizeMap(byDeck),
    byOpponentArchetype: finalizeMap(byArchetype),
    byFormat: finalizeMap(byFormat),
    onThePlay: finalize(play),
    onTheDraw: finalize(draw),
  };
};
