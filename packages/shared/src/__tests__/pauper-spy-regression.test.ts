import { describe, expect, it } from 'vitest';
import { type CatalogueArchetype, CatalogueArchetypeSchema } from '../metagame/catalogue.ts';
import { MetagameClassifier } from '../metagame/classifier.ts';
import live from '../metagame/fixtures/pauper-spy-live.json' with { type: 'json' };

/**
 * Regression (live Pauper match, 2026-12-17, ADR-0048): the opponent showed Forest ×3, Land Grant,
 * Generous Ent, Wall of Roots, Saruli Caretaker, Gatecreeper Vine and Quirion Ranger; the overlay
 * stayed empty until the last one, then said "Stompy 63 %". The deck was Spy Combo (5.8 % of Pauper
 * on endstep.cc over the last 30 days).
 *
 * Cause: that page was scoring the bundled curated catalogue, whose 13 Pauper archetypes have no Spy
 * deck and none of those cards but Quirion Ranger (Stompy's): no evidence for eight cards, then the
 * only archetype listing one. The live list (fixture = an excerpt of it) names the deck from the
 * first non-basic card, and with basic lands as weak evidence a guess shows from the first land.
 */
const archetypes: CatalogueArchetype[] = live.archetypes.map((a) => CatalogueArchetypeSchema.parse(a));
const classifier = new MetagameClassifier({ formats: { pauper: archetypes } });
const estimate = (cards: readonly string[]) => classifier.estimate(cards, 3, { format: 'pauper' });

const reported = [
  'Forest',
  'Forest',
  'Land Grant',
  'Generous Ent',
  'Forest',
  'Wall of Roots',
  'Saruli Caretaker',
  'Gatecreeper Vine',
  'Quirion Ranger',
];

describe('Pauper Spy Combo on the live endstep.cc metagame', () => {
  it('shows a best guess from the first land, a green deck, and never a certain one', () => {
    const first = estimate(['Forest']);
    expect(first.length).toBeGreaterThan(0);
    const [top] = first;
    expect(top?.matchedCards).toEqual(['Forest']);
    expect(top?.confidence).toBeLessThan(0.4);
    for (const e of first)
      expect(archetypes.find((a) => a.id === e.archetypeId)?.signature).toContainEqual(
        expect.objectContaining({ name: 'Forest' }),
      );
  });

  it('names Spy Combo from the first non-basic card on, and refines card by card', () => {
    let previous = 0;
    for (let seen = 3; seen <= reported.length; seen++) {
      const [top] = estimate(reported.slice(0, seen));
      expect(top?.name, reported.slice(0, seen).join(', ')).toBe('Spy Combo');
      expect(top?.confidence ?? 0).toBeGreaterThanOrEqual(previous - 1e-9);
      previous = top?.confidence ?? 0;
    }
    expect(previous).toBeGreaterThan(0.95);
  });

  it('keeps the colours apart: blue-black lands point to the Dimir deck, not the green ones', () => {
    const [top] = estimate(['Island', 'Swamp']);
    expect(top?.name).toBe('Dimir Control');
    // One real card still outweighs the lands.
    expect(estimate(['Island', 'Swamp', 'Generous Ent'])[0]?.name).toBe('Spy Combo');
  });
});
