import { describe, expect, it } from 'vitest';
import { TapLensDatabase } from './db/database';
import { DexieMatchRepository } from './db/match-repository';
import { computeStatsSummary } from './stats-service';

describe('computeStatsSummary', () => {
  it('summarises stored matches', async () => {
    const repo = new DexieMatchRepository(new TapLensDatabase(`test-${crypto.randomUUID()}`));
    await repo.save({
      id: crypto.randomUUID(),
      startedAt: '2026-12-01T10:00:00.000Z',
      format: 'modern',
      deckId: crypto.randomUUID(),
      result: 'win',
      games: [{ number: 1, onThePlay: true, result: 'win', opponentCardsSeen: [] }],
    });
    const summary = await computeStatsSummary(repo);
    expect(summary).toMatchObject({ matches: 1, wins: 1, winRate: 1, playWinRate: 1, drawWinRate: null });
    expect(summary.byDeck).toHaveLength(1);
  });
});
