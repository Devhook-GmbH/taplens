import { describe, expect, it } from 'vitest';
import type { MetagameCatalogue } from '../metagame/catalogue.ts';
import { MetagameClassifier } from '../metagame/classifier.ts';
import {
  detectFormat,
  formatFromDeckSize,
  legalCandidates,
  normalizeFormatName,
} from '../metagame/format-detection.ts';
import { encodeLegality } from '../metagame/legality.ts';
import seed from '../metagame/seed-catalogue.json' with { type: 'json' };

const catalogue = seed as MetagameCatalogue;
const classifier = new MetagameClassifier(catalogue);

describe('format detection', () => {
  it('normalises protocol labels to our formats only', () => {
    expect(normalizeFormatName('Standard')).toBe('standard');
    expect(normalizeFormatName('HISTORIC_BRAWL')).toBe('commander');
    expect(normalizeFormatName('standard-brawl')).toBe('commander');
    expect(normalizeFormatName('Commander')).toBe('commander');
    expect(normalizeFormatName('pauper')).toBe('pauper');
    expect(normalizeFormatName('Booster Draft')).toBe('limited');
    expect(normalizeFormatName('Pioneer')).toBe('pioneer');
    expect(normalizeFormatName('<script>')).toBeNull();
    expect(normalizeFormatName('x'.repeat(41))).toBeNull();
    expect(normalizeFormatName(42)).toBeNull();
  });

  it('reads the format family from the deck size', () => {
    expect(formatFromDeckSize(100)).toBe('commander');
    expect(formatFromDeckSize(40)).toBe('limited');
    expect(formatFromDeckSize(60)).toBeNull();
    expect(formatFromDeckSize(null)).toBeNull();
    expect(formatFromDeckSize(0)).toBeNull();
    expect(formatFromDeckSize(59.5)).toBeNull();
  });

  it('prefers the protocol, then the deck size, then legality', () => {
    const legality = catalogue.legality;
    expect(detectFormat({ protocolFormat: 'Modern', deckSize: 100, cards: [], legality })).toEqual({
      format: 'modern',
      source: 'protocol',
      candidates: ['modern'],
    });
    expect(detectFormat({ deckSize: 100, cards: ['Goblin Guide'], legality }).source).toBe('deck-size');
    expect(detectFormat({ cards: ['Goblin Guide', 'Lava Spike'], legality })).toMatchObject({
      format: 'modern',
      source: 'legality',
    });
    expect(detectFormat({ cards: ['Unknown Card', 'Island'], legality })).toEqual({
      format: 'other',
      source: null,
      candidates: [],
    });
  });

  it('uses the narrowest consistent format, deterministically', () => {
    const legality = {
      'Std Card': encodeLegality(['standard', 'pioneer', 'modern', 'legacy', 'vintage']),
      'Old Card': encodeLegality(['legacy', 'vintage']),
      'Common Card': encodeLegality(['modern', 'legacy', 'vintage', 'pauper']),
    };
    expect(legalCandidates(['Std Card'], legality)).toEqual([
      'standard',
      'pioneer',
      'modern',
      'legacy',
      'vintage',
    ]);
    expect(legalCandidates(['Std Card', 'Old Card'], legality)).toEqual(['legacy', 'vintage']);
    expect(legalCandidates(['Common Card'], legality)).toEqual(['modern', 'pauper', 'legacy', 'vintage']);
    expect(detectFormat({ cards: ['Std Card', 'Old Card'], legality }).format).toBe('legacy');
  });

  it('lets archetype evidence break a legality tie', () => {
    const cards = ['Delver of Secrets', 'Daze', 'Wasteland', 'Force of Will'];
    const plain = detectFormat({ cards, legality: catalogue.legality });
    const withArchetypes = detectFormat({
      cards,
      legality: catalogue.legality,
      archetypeFormat: (candidates) => classifier.bestFormat(cards, candidates),
    });
    expect(withArchetypes).toMatchObject({ format: 'legacy', source: 'archetype' });
    expect(plain.candidates).toContain('legacy');
    const ignored = detectFormat({ cards, legality: catalogue.legality, archetypeFormat: () => 'standard' });
    expect(ignored.source).toBe('legality');
  });
});
