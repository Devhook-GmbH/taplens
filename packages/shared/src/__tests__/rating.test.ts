import { describe, expect, it } from 'vitest';
import { ratingSeries } from '../domain/rating.ts';
import { BRIDGE_SOURCE, BridgeEnvelopeSchema } from '../endstep/bridge.ts';
import { projectLadders } from '../endstep/history-projection.ts';
import type { Match } from '../schemas/match.ts';

/** ADR-0063: the player's own rating, numbers only, this device only. */

describe('projectLadders (in the page)', () => {
  it('keeps per format the shown number (score, else rating), the rank and provisional, nothing else', () => {
    const ladders = projectLadders({
      username: 'Viewer',
      ladders: [
        { formatId: 'Pauper', score: 1611, rating: 1500.4, rank: 88, rankedCount: 900, provisional: false },
        { formatId: 'duel-commander', rating: 1420, rank: 0 },
        { formatId: 'canadian-highlander', score: 1300 }, // a game we have no format for
        { formatId: 'Modern', score: 'high' },
        'nonsense',
      ],
    });
    expect(ladders).toEqual([
      { format: 'pauper', rating: 1611, rank: 88, provisional: false },
      { format: 'commander', rating: 1420 },
    ]);
    expect(JSON.stringify(ladders)).not.toMatch(/Viewer|900/);
    const envelope = { source: BRIDGE_SOURCE, version: 1, kind: 'ladders', ladders };
    expect(BridgeEnvelopeSchema.safeParse(envelope).success).toBe(true);
    const leaky = { ...envelope, ladders: [{ ...ladders[0], username: 'Viewer' }] };
    expect(BridgeEnvelopeSchema.safeParse(leaky).success).toBe(false);
    expect(projectLadders(null)).toEqual([]);
  });
});

describe('ratingSeries', () => {
  const match = (day: number, format: Match['format'], rating?: number): Match => ({
    id: `00000000-0000-4000-8000-${String(day).padStart(12, '0')}`,
    startedAt: `2026-12-${String(day).padStart(2, '0')}T20:00:00.000Z`,
    format,
    games: [],
    ...(rating === undefined ? {} : { rating: { rating, provisional: day === 1 } }),
  });

  it('per format, oldest first, ranked matches with a rating only', () => {
    const series = ratingSeries([
      match(3, 'pauper', 1620),
      match(1, 'pauper', 1600),
      match(2, 'pauper'),
      match(4, 'modern', 1400),
    ]);
    expect(series.get('pauper')).toEqual([
      { startedAt: '2026-12-01T20:00:00.000Z', rating: 1600, provisional: true },
      { startedAt: '2026-12-03T20:00:00.000Z', rating: 1620, provisional: false },
    ]);
    expect([...series.keys()]).toEqual(['pauper', 'modern']);
  });
});
