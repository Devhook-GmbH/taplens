import { describe, expect, it } from 'vitest';
import { summarizePerformance } from '../domain/stats.ts';
import type { Match } from '../schemas/match.ts';

const match = (overrides: Partial<Match>): Match => ({
  id: crypto.randomUUID(),
  startedAt: '2026-12-01T10:00:00.000Z',
  format: 'modern',
  games: [],
  ...overrides,
});

describe('summarizePerformance', () => {
  it('returns null win rate without data', () => {
    const summary = summarizePerformance([]);
    expect(summary.matches.winRate).toBeNull();
    expect(summary.byDeck.size).toBe(0);
  });

  it('aggregates totals, per deck, per archetype and play/draw', () => {
    const summary = summarizePerformance([
      match({
        deckId: 'a',
        opponentArchetypeId: 'burn',
        result: 'win',
        games: [
          { number: 1, onThePlay: true, result: 'win', opponentCardsSeen: [] },
          { number: 2, onThePlay: false, result: 'loss', opponentCardsSeen: [] },
          { number: 3, onThePlay: true, result: 'win', opponentCardsSeen: [] },
        ],
      }),
      match({ deckId: 'a', result: 'loss' }),
      match({
        result: 'draw',
        games: [{ number: 1, onThePlay: false, result: 'draw', opponentCardsSeen: [] }],
      }),
      match({ deckId: 'b' }), // unfinished: ignored for match totals
    ]);

    expect(summary.matches).toEqual({ wins: 1, losses: 1, draws: 1, winRate: 0.5 });
    expect(summary.byDeck.get('a')?.winRate).toBe(0.5);
    expect(summary.byDeck.get('unassigned')?.draws).toBe(1);
    expect(summary.byDeck.has('b')).toBe(false);
    expect(summary.byOpponentArchetype.get('burn')?.wins).toBe(1);
    expect(summary.onThePlay).toEqual({ wins: 2, losses: 0, draws: 0, winRate: 1 });
    expect(summary.onTheDraw).toEqual({ wins: 0, losses: 1, draws: 1, winRate: 0 });
  });
});
