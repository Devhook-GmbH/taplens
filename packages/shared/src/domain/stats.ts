import type { Deck } from '../schemas/deck.ts';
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

/**
 * Whether a match counts in win rates, matchups and trends: a practice match against a bot is kept in
 * the history but never counted (ADR-0060).
 */
export const countsInStats = (match: Pick<Match, 'vsBot'>): boolean => match.vsBot !== true;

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

export interface RevisionStats {
  /** null = the deck as saved (base list). */
  readonly revisionId: string | null;
  readonly added: readonly { name: string; count: number }[];
  readonly removed: readonly { name: string; count: number }[];
  readonly record: Record;
  /** Win-rate difference versus the base list (percentage points as a fraction); null without data. */
  readonly delta: number | null;
}

/**
 * Win rate of a deck per revision (card diff): what swapping a few cards did. The base list comes
 * first, then revisions oldest first. Matches pointing at a revision the deck no longer has count
 * for the base.
 */
export const deckRevisionStats = (
  deck: Pick<Deck, 'id' | 'revisions'>,
  matches: readonly Match[],
): RevisionStats[] => {
  const revisions = deck.revisions ?? [];
  const known = new Set(revisions.map((r) => r.id));
  const records = new Map<string | null, ReturnType<typeof emptyRecord>>([[null, emptyRecord()]]);
  for (const r of revisions) records.set(r.id, emptyRecord());
  for (const match of matches) {
    if (match.deckId !== deck.id || !match.result) continue;
    const key = match.deckRevisionId && known.has(match.deckRevisionId) ? match.deckRevisionId : null;
    const record = records.get(key);
    if (record) tally(record, match.result);
  }
  const base = finalize(records.get(null) ?? emptyRecord());
  const row = (
    revisionId: string | null,
    added: RevisionStats['added'],
    removed: RevisionStats['removed'],
  ) => {
    const record = finalize(records.get(revisionId) ?? emptyRecord());
    const delta =
      revisionId === null || record.winRate === null || base.winRate === null
        ? null
        : record.winRate - base.winRate;
    return { revisionId, added, removed, record, delta };
  };
  return [row(null, [], []), ...revisions.map((r) => row(r.id, r.added, r.removed))];
};

export interface PlayDrawSplit {
  /** Games played first, with a result. */
  readonly onThePlay: Record;
  /** Games played second, with a result. */
  readonly onTheDraw: Record;
  /**
   * Finished matches that add nothing to the split: no game of theirs has a recorded result (a match
   * entered after the fact, a client that never reported who played first).
   */
  readonly unrecorded: number;
}

/**
 * Win rate on the play vs on the draw, game by game (who goes first changes every game). Games without
 * a result are left out, never guessed; finished matches with none are counted apart.
 */
export const playDrawSplit = (matches: readonly Match[]): PlayDrawSplit => {
  const play = emptyRecord();
  const draw = emptyRecord();
  let unrecorded = 0;
  for (const match of matches) {
    let counted = false;
    for (const game of match.games) {
      if (!game.result) continue;
      tally(game.onThePlay ? play : draw, game.result);
      counted = true;
    }
    if (!counted && match.result) unrecorded++;
  }
  return { onThePlay: finalize(play), onTheDraw: finalize(draw), unrecorded };
};
