import { summarizePerformance } from '@taplens/shared';
import type { MatchRepository } from './db/match-repository';
import type { StatsSummary } from './messaging';

export const computeStatsSummary = async (repository: MatchRepository): Promise<StatsSummary> => {
  const matches = await repository.list();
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
