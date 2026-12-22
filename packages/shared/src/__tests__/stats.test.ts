import { describe, expect, it } from 'vitest';
import { countsInStats, playDrawSplit, summarizePerformance } from '../domain/stats.ts';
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

describe('playDrawSplit', () => {
  it('splits game results by who went first and counts finished matches it cannot place', () => {
    const split = playDrawSplit([
      match({
        result: 'win',
        games: [
          { number: 1, onThePlay: true, result: 'win', opponentCardsSeen: [] },
          { number: 2, onThePlay: false, result: 'loss', opponentCardsSeen: [] },
          { number: 3, onThePlay: false, result: 'win', opponentCardsSeen: [] },
        ],
      }),
      // A game without a result is never guessed.
      match({ games: [{ number: 1, onThePlay: true, opponentCardsSeen: [] }] }),
      match({ result: 'loss', games: [{ number: 1, onThePlay: true, opponentCardsSeen: [] }] }),
      match({ result: 'draw', games: [] }),
      match({
        result: 'loss',
        games: [{ number: 1, onThePlay: true, result: 'draw', opponentCardsSeen: [] }],
      }),
    ]);
    expect(split.onThePlay).toEqual({ wins: 1, losses: 0, draws: 1, winRate: 1 });
    expect(split.onTheDraw).toEqual({ wins: 1, losses: 1, draws: 0, winRate: 0.5 });
    expect(split.unrecorded).toBe(2);
  });

  it('has no win rate without games', () => {
    const split = playDrawSplit([]);
    expect(split.onThePlay.winRate).toBeNull();
    expect(split.onTheDraw.winRate).toBeNull();
    expect(split.unrecorded).toBe(0);
  });
});

describe('countsInStats', () => {
  it('leaves practice matches against a bot out of the numbers (ADR-0060)', () => {
    expect(countsInStats(match({}))).toBe(true);
    expect(countsInStats(match({ vsBot: true }))).toBe(false);
  });
});
