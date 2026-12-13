import { describe, expect, it } from 'vitest';
import { hypergeometricPmf, libraryDrawOdds, probabilityAtLeast } from '../domain/probability.ts';

describe('hypergeometric probabilities', () => {
  it('matches the known opening-hand value (4-of in 60, 7 cards ≈ 39.95%)', () => {
    expect(probabilityAtLeast(60, 4, 7)).toBeCloseTo(0.3995, 4);
  });

  it('pmf sums to 1 over the support', () => {
    const total = [0, 1, 2, 3, 4].reduce((sum, k) => sum + hypergeometricPmf(60, 4, 7, k), 0);
    expect(total).toBeCloseTo(1, 10);
  });

  it('handles edge cases', () => {
    expect(probabilityAtLeast(40, 0, 7)).toBe(0);
    expect(probabilityAtLeast(10, 10, 1)).toBe(1);
    expect(probabilityAtLeast(60, 4, 7, 0)).toBe(1);
    expect(hypergeometricPmf(60, 4, 7, 5)).toBe(0);
  });

  it('rejects impossible parameters', () => {
    expect(() => probabilityAtLeast(10, 11, 1)).toThrow(RangeError);
    expect(() => probabilityAtLeast(10, 2, 11)).toThrow(RangeError);
    expect(() => probabilityAtLeast(10, 1.5, 1)).toThrow(RangeError);
  });
});

describe('libraryDrawOdds', () => {
  it('sorts by next-draw probability and skips exhausted cards', () => {
    const odds = libraryDrawOdds(
      new Map([
        ['Lightning Bolt', 3],
        ['Mountain', 10],
        ['Gone', 0],
      ]),
      2,
    );
    expect(odds.map((o) => o.card)).toEqual(['Mountain', 'Lightning Bolt']);
    expect(odds[1]?.nextDraw).toBeCloseTo(3 / 13);
    expect(odds[1]?.withinHorizon).toBeCloseTo(1 - (10 / 13) * (9 / 12));
  });

  it('returns nothing for an empty library', () => {
    expect(libraryDrawOdds(new Map())).toEqual([]);
  });
});
