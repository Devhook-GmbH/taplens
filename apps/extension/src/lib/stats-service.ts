import { countsInStats, summarizePerformance } from '@taplens/shared';
import type { MatchRepository } from './db/match-repository';
import type { StatsSummary } from './messaging';

export const computeStatsSummary = async (repository: MatchRepository): Promise<StatsSummary> => {
  // Practice matches against a bot stay in the history, never in the numbers (ADR-0060).
  const matches = (await repository.list()).filter(countsInStats);
  const summary = summarizePerformance(matches);
  return {
    matches: matches.length,
    wins: summary.matches.wins,
    losses: summary.matches.losses,
    draws: summary.matches.draws,
    winRate: summary.matches.winRate,
    playWinRate: summary.onThePlay.winRate,
    drawWinRate: summary.onTheDraw.winRate,
    byDeck: [...summary.byDeck].map(([deckId, record]) => ({
      deckId,
      winRate: record.winRate,
      played: record.wins + record.losses + record.draws,
    })),
  };
};
