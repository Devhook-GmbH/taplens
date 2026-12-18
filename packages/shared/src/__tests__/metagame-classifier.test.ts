import { describe, expect, it } from 'vitest';
import type { MetagameCatalogue } from '../metagame/catalogue.ts';
import { MetagameClassifier } from '../metagame/classifier.ts';
import seed from '../metagame/seed-catalogue.json' with { type: 'json' };

const classifier = new MetagameClassifier(seed as MetagameCatalogue);

describe('metagame classifier', () => {
  it('identifies an archetype from a few characteristic cards, with growing confidence', () => {
    const [one] = classifier.estimate(['Goblin Guide'], 3, { format: 'modern' });
    const [two] = classifier.estimate(['Goblin Guide', 'Lava Spike'], 3, { format: 'modern' });
    expect(one?.archetypeId).toBe('modern-burn');
    expect(two?.archetypeId).toBe('modern-burn');
    expect(two?.confidence ?? 0).toBeGreaterThan(one?.confidence ?? 1);
    expect(two?.confidence ?? 0).toBeGreaterThan(0.9);
    expect(two?.matchedCards).toEqual(['Goblin Guide', 'Lava Spike']);
  });

  it('a shared staple alone stays uncertain; posteriors never exceed 1 in total', () => {
    const estimates = classifier.estimate(['Lightning Bolt'], 10, { format: 'modern' });
    expect(estimates.length).toBeGreaterThan(0);
    expect(estimates[0]?.confidence ?? 1).toBeLessThan(0.6);
    expect(estimates.reduce((t, e) => t + e.confidence, 0)).toBeLessThanOrEqual(1 + 1e-9);
  });

  it('restricts candidates to the detected format, or searches every format when unknown', () => {
    const cards = ['Delver of Secrets', 'Daze', 'Force of Will'];
    expect(classifier.estimate(cards, 1, { format: 'legacy' })[0]?.format).toBe('legacy');
    expect(classifier.estimate(cards, 1, { format: 'modern' })).toEqual([]);
    expect(classifier.estimate(cards, 1)[0]?.archetypeId).toBe('legacy-tempo');
    expect(classifier.estimate(cards, 1, { format: 'other' })[0]?.archetypeId).toBe('legacy-tempo');
  });

  it('tolerates spelling differences and ignores basics, unknown cards and duplicates', () => {
    const [top] = classifier.estimate(
      ['URZA’S TOWER', "Urza's Mine", 'Forest', 'Forest', 'Some New Card'],
      1,
      {
        format: 'modern',
      },
    );
    expect(top?.archetypeId).toMatch(/tron/);
    expect(classifier.estimate(['Forest', 'Some New Card'])).toEqual([]);
    expect(classifier.estimate([])).toEqual([]);
    expect(classifier.estimate(['Goblin Guide'], 0)).toEqual([]);
  });

  it('counts a basic land only where a signature lists it (live lists, ADR-0048), as weak evidence', () => {
    const live = new MetagameClassifier({
      formats: {
        pauper: [
          {
            id: 'g',
            name: 'Green',
            signature: [
              { name: 'Nest Invader', weight: 1 },
              { name: 'Forest', weight: 0.25 },
            ],
          },
          {
            id: 'b',
            name: 'Black',
            signature: [
              { name: 'Chittering Rats', weight: 1 },
              { name: 'Swamp', weight: 0.25 },
            ],
          },
          { id: 'u', name: 'Blue', signature: [{ name: 'Counterspell', weight: 1 }] },
        ],
      },
    });
    const [land] = live.estimate(['Forest'], 3, { format: 'pauper' });
    expect(land?.name).toBe('Green');
    expect(land?.matchedCards).toEqual(['Forest']);
    // A real card outweighs a land of another colour.
    expect(live.estimate(['Forest', 'Chittering Rats'], 1, { format: 'pauper' })[0]?.name).toBe('Black');
    expect(live.estimate(['Island'], 3, { format: 'pauper' })).toEqual([]);
  });

  it('uses metagame shares as priors when every archetype has one', () => {
    const shared = (a: number, b: number) =>
      new MetagameClassifier({
        formats: {
          modern: [
            {
              id: 'a',
              name: 'A',
              share: a,
              signature: [
                { name: 'Staple', weight: 1 },
                { name: 'Only A', weight: 1 },
              ],
            },
            {
              id: 'b',
              name: 'B',
              share: b,
              signature: [
                { name: 'Staple', weight: 1 },
                { name: 'Only B', weight: 1 },
              ],
            },
          ],
        },
      }).estimate(['Staple'], 1)[0]?.archetypeId;
    expect(shared(0.8, 0.2)).toBe('a');
    expect(shared(0.2, 0.8)).toBe('b');
  });

  it('an empty catalogue classifies nothing', () => {
    const empty = new MetagameClassifier({ formats: {} });
    expect(empty.estimate(['Goblin Guide'])).toEqual([]);
    expect(empty.formats).toEqual([]);
    expect(classifier.formats).toContain('pauper');
  });

  it('breaks format ties with the most confident archetype among candidates', () => {
    expect(classifier.bestFormat(['Delver of Secrets', 'Daze', 'Wasteland'], ['modern', 'legacy'])).toBe(
      'legacy',
    );
    expect(classifier.bestFormat(['Lightning Bolt'], ['modern', 'legacy'], 0.99)).toBeNull();
  });

  it('is fast: a median estimate well under 1 ms (strict p99 budget: apps/extension perf suite)', () => {
    const cards = [
      'Goblin Guide',
      'Lightning Bolt',
      'Rift Bolt',
      'Counterspell',
      "Urza's Saga",
      'Thoughtseize',
    ];
    const timings: number[] = [];
    for (let i = 0; i < 500; i += 1) {
      const start = performance.now();
      classifier.estimate(cards, 3, i % 2 === 0 ? { format: 'modern' } : {});
      timings.push(performance.now() - start);
    }
    timings.sort((a, b) => a - b);
    expect(timings[Math.floor(timings.length / 2)] ?? Number.POSITIVE_INFINITY).toBeLessThan(1);
  });
});
