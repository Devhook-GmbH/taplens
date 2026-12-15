import { describe, expect, it } from 'vitest';
import { type CatalogueArchetype, CatalogueArchetypeSchema } from '../metagame/catalogue.ts';
import { MetagameClassifier } from '../metagame/classifier.ts';
import live from '../metagame/fixtures/pauper-dimir-live.json' with { type: 'json' };

/**
 * Regression (live Pauper match, 2026-12-15): Faerie Seer, Island, Lórien Revealed, Contaminated
 * Aquifer and Counterspell were estimated "Dimir Control 98 % · Dimir Faeries 2 %".
 *
 * Investigated on the live endstep.cc metagame the extension uses (fixture = an excerpt of it): the
 * estimate is right for endstep.cc's names. endstep.cc calls the Faerie Seer / Spellstutter Sprite /
 * Ninja of the Deep Hours / Snuff Out shell "Dimir Control" (9.2 % of Pauper, Faerie Seer in 61 % of
 * its lists), while its "Dimir Faeries" is a 0.4 % artifact build (Seat of the Synod 96 %, Refurbished
 * Familiar 91 %, Faerie Seer 37 %). Every card on that board is played more often in the former, and
 * its prior is 21× larger; a plain naive Bayes over play rates (Endstep-Tracker's) gives ~99 % too.
 * Format staples are already down-weighted (IDF, ADR-0019): these tests pin that one signature card
 * moves the estimate decisively, and that staples alone never look certain.
 */
const archetypes: CatalogueArchetype[] = live.archetypes.map((a) => CatalogueArchetypeSchema.parse(a));
const classifier = new MetagameClassifier({ formats: { pauper: archetypes } });
const estimate = (cards: readonly string[]) => classifier.estimate(cards, 3, { format: 'pauper' });

const reported = ['Faerie Seer', 'Island', 'Lórien Revealed', 'Contaminated Aquifer', 'Counterspell'];

describe('Pauper Dimir boards on the live endstep.cc metagame', () => {
  it('reads the reported board as endstep.cc’s Faerie Seer shell ("Dimir Control"), Faeries second', () => {
    const [top, second] = estimate(reported);
    expect(top?.name).toBe('Dimir Control');
    expect(top?.matchedCards).toContain('Faerie Seer');
    expect(top?.matchedCards).not.toContain('Island'); // basics carry no evidence
    expect(second?.name).toBe('Dimir Faeries');
  });

  it('flips to Dimir Faeries on one of its own signature cards', () => {
    for (const signature of ['Refurbished Familiar', 'Seat of the Synod']) {
      const [top] = estimate([...reported, signature]);
      expect(top?.name, signature).toBe('Dimir Faeries');
      expect(top?.confidence, signature).toBeGreaterThan(0.6);
    }
  });

  it('without black evidence, the Faerie Seer shell is Mono Blue Faeries', () => {
    const [top] = estimate([
      'Faerie Seer',
      'Island',
      'Counterspell',
      'Spellstutter Sprite',
      'Faerie Miscreant',
    ]);
    expect(top?.name).toBe('Mono Blue Faeries');
    expect(top?.confidence).toBeGreaterThan(0.9);
  });

  it('format staples alone stay uncertain', () => {
    for (const board of [['Counterspell'], ['Island', 'Lórien Revealed', 'Counterspell']]) {
      const [top] = estimate(board);
      expect(top?.confidence, board.join(' + ')).toBeLessThan(0.5);
    }
  });

  it('a revealed hand adds evidence like a played card', () => {
    // Duress reveals Spellstutter Sprite and Snuff Out: the Dimir Faerie Seer shell, decisively.
    const [top] = estimate([...reported, 'Spellstutter Sprite', 'Snuff Out']);
    expect(top?.name).toBe('Dimir Control');
    expect(top?.confidence).toBeGreaterThan(0.99);
  });
});
