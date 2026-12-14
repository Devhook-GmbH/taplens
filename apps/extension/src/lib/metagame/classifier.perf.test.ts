import { performance } from 'node:perf_hooks';
import { type Deck, detectFormat, MetagameClassifier, recognizeDeck } from '@taplens/shared';
import { describe, expect, it } from 'vitest';
import { seedCatalogue } from './seed';

/**
 * Metagame classifier, format inference and deck recognition timings (`pnpm test:perf`, CI job
 * "perf", ADR-0019). Budgets on p99 of the best of three rounds (wall clock: co-tenant preemption
 * only ever adds time, a real regression slows every round): classifier < 1 ms per estimate;
 * format inference and deck recognition < 5 ms (the match-tracker budget).
 * Deterministic inputs: seeded PRNG over the real seed catalogue.
 */
const ROUNDS = 3;
const SAMPLES = 2_000;

const prng = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const p99 = (timings: number[]) => {
  const sorted = [...timings].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * 0.99)] ?? Number.POSITIVE_INFINITY;
};
const bestP99 = (run: () => number[]) => Math.min(...Array.from({ length: ROUNDS }, () => p99(run())));

const pool = Object.keys(seedCatalogue.legality);
const classifier = new MetagameClassifier(seedCatalogue);
const random = prng(42);
const hands = Array.from({ length: SAMPLES }, () =>
  Array.from(
    { length: 4 + Math.floor(random() * 26) },
    () => pool[Math.floor(random() * pool.length)] ?? 'Island',
  ),
);
const decks: Deck[] = Array.from({ length: 40 }, (_, i) => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
  name: `Deck ${i}`,
  format: 'modern',
  mainboard: Array.from({ length: 15 }, () => ({
    name: pool[Math.floor(random() * pool.length)] ?? 'Island',
    count: 4,
  })),
  sideboard: [],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
}));

const time = (fn: (cards: string[]) => unknown) => () =>
  hands.map((cards) => {
    const start = performance.now();
    fn(cards);
    return performance.now() - start;
  });

describe('metagame performance (ADR-0019)', () => {
  it('classifies in < 1 ms (p99), scoped to a format or across every format', () => {
    time((cards) => classifier.estimate(cards))(); // warm-up
    expect(bestP99(time((cards) => classifier.estimate(cards, 3)))).toBeLessThan(1);
    expect(bestP99(time((cards) => classifier.estimate(cards, 3, { format: 'modern' })))).toBeLessThan(1);
  });

  it('infers the format and recognises the deck in < 5 ms (p99)', () => {
    const format = time((cards) =>
      detectFormat({
        cards,
        legality: seedCatalogue.legality,
        archetypeFormat: (candidates) => classifier.bestFormat(cards, candidates),
      }),
    );
    const recognise = time((cards) =>
      recognizeDeck(
        cards.map((name) => ({ name, count: 1 })),
        decks,
        'modern',
      ),
    );
    format();
    recognise();
    expect(bestP99(format)).toBeLessThan(5);
    expect(bestP99(recognise)).toBeLessThan(5);
  });
});
