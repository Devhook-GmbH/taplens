import { describe, expect, it } from 'vitest';
import type { MetagameCatalogue } from '../metagame/catalogue.ts';
import { MetagameClassifier } from '../metagame/classifier.ts';
import { detectFormat } from '../metagame/format-detection.ts';
import { liveScope } from '../metagame/live-scope.ts';
import seed from '../metagame/seed-catalogue.json' with { type: 'json' };

const catalogue = seed as MetagameCatalogue;
const classifier = new MetagameClassifier(catalogue);
const formatOf = (id: string) =>
  Object.entries(catalogue.formats).find(([, list]) => list?.some((a) => a.id === id))?.[0];

/**
 * Regression (real game, 2026-12-15, Game 2 between games): an Azorius Ephemerate opponent in Pauper
 * was shown as "Dimir Terror 22%" with a Modern archetype ("Goryo's Vengeance 13%") leaking in — the
 * format was unknown, every format was searched, and no Pauper archetype knew Ephemerate.
 */
const SEEN = [
  'Snow-Covered Island',
  'Preordain',
  'Perilous Landscape',
  'Augur of Bolas',
  'Plunder the Trollshaws',
  'Snow-Covered Plains',
  'Glacial Floodplain',
  'Mulldrifter',
  'Ephemerate',
];

describe('Pauper Azorius Ephemerate regression', () => {
  it('detects Pauper from the cards alone and ranks Azorius Ephemerate first, with no other format leaking', () => {
    const scope = liveScope({ matchFormat: 'other', cards: SEEN }, catalogue.legality, classifier);
    expect(scope).toMatchObject({ established: true, options: { format: 'pauper' } });
    const estimates = classifier.estimate(SEEN, 3, scope.options);
    const [top, second, ...rest] = estimates;
    expect(top?.archetypeId).toBe('pauper-azorius-ephemerate');
    // High confidence (0.80 on the 2026-12-15.2 catalogue): only its sibling list shares the cards
    // seen (basic lands, the one thing that tells them apart, carry no evidence).
    expect(top?.confidence).toBeGreaterThanOrEqual(0.75);
    expect(second?.archetypeId).toBe('pauper-jeskai-ephemerate');
    expect(top?.confidence ?? 0).toBeGreaterThan(4 * (second?.confidence ?? 1));
    for (const other of rest) expect(other.confidence, other.archetypeId).toBeLessThan(0.01);
    expect(estimates.every((e) => e.format === 'pauper')).toBe(true);
    expect(estimates.map((e) => e.archetypeId)).not.toContain('modern-goryos');
  });

  it('ranks it first card after card, once the signature shows', () => {
    for (let n = 4; n <= SEEN.length; n++) {
      const cards = SEEN.slice(0, n);
      const scope = liveScope({ cards }, catalogue.legality, classifier);
      const [top] = classifier.estimate(cards, 3, scope.options);
      expect(top?.archetypeId, cards.join(', ')).toMatch(/^pauper-(azorius|jeskai)-ephemerate$/);
    }
  });

  it('with the format given by the client, never scores another format', () => {
    const estimates = classifier.estimate(SEEN, 10, { format: 'pauper' });
    expect(estimates[0]).toMatchObject({ archetypeId: 'pauper-azorius-ephemerate' });
    expect(new Set(estimates.map((e) => formatOf(e.archetypeId)))).toEqual(new Set(['pauper']));
  });

  it('even across every format, legality and signatures keep Azorius Ephemerate on top', () => {
    const [top] = classifier.estimate(SEEN, 3);
    expect(top?.archetypeId).toBe('pauper-azorius-ephemerate');
  });

  it('a card illegal in a format rules out that format’s archetypes', () => {
    const legality = { ...catalogue.legality, 'Test Rare': 4 /* modern only */ };
    const strict = new MetagameClassifier({ ...catalogue, legality });
    const estimates = strict.estimate(['Ephemerate', 'Test Rare'], 10, { formats: ['modern', 'pauper'] });
    expect(estimates.length).toBeGreaterThan(0);
    expect(estimates.every((e) => e.format === 'modern')).toBe(true);
    // Within an established format it only decides nothing: the estimate stays.
    expect(strict.estimate(['Ephemerate', 'Test Rare'], 1, { format: 'pauper' })[0]?.format).toBe('pauper');
  });

  it('commons only: Pauper wins over the wider formats they are legal in', () => {
    const commons = ['Mulldrifter', 'Augur of Bolas', 'Glacial Floodplain', 'Perilous Landscape'];
    expect(detectFormat({ cards: commons, legality: catalogue.legality })).toMatchObject({
      format: 'pauper',
      source: 'legality',
    });
    expect(detectFormat({ cards: commons.slice(0, 3), legality: catalogue.legality }).format).toBe('modern');
    // A weak legality guess is not established: every format legality allows stays a candidate.
    const weak = liveScope({ cards: ['Counterspell'] }, catalogue.legality, null);
    expect(weak.established).toBe(false);
    expect(weak.options.formats).toEqual(weak.detection.candidates);
  });

  it('the format of the player’s deck establishes the scope', () => {
    expect(liveScope({ deckFormat: 'premodern', cards: [] }, catalogue.legality, classifier)).toMatchObject({
      established: true,
      options: { format: 'premodern' },
      detection: { source: 'deck' },
    });
    expect(liveScope({ cards: [] }, catalogue.legality, classifier).options).toEqual({});
  });
});
