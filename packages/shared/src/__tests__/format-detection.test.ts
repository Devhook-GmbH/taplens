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
    expect(normalizeFormatName('HISTORIC_BRAWL')).toBe('brawl');
    expect(normalizeFormatName('standard-brawl')).toBe('brawl');
    expect(normalizeFormatName('Brawl')).toBe('brawl');
    expect(normalizeFormatName('Commander')).toBe('commander');
    expect(normalizeFormatName('duel commander')).toBe('commander');
    expect(normalizeFormatName('Historic')).toBe('historic');
    expect(normalizeFormatName('TIMELESS')).toBe('timeless');
    expect(normalizeFormatName('alchemy')).toBe('alchemy');
    expect(normalizeFormatName('Penny Dreadful')).toBe('penny');
    expect(normalizeFormatName('penny_dreadful')).toBe('penny');
    expect(normalizeFormatName('Vintage')).toBe('vintage');
    expect(normalizeFormatName('Premodern')).toBe('premodern');
    expect(normalizeFormatName('pauper')).toBe('pauper');
    expect(normalizeFormatName('Booster Draft')).toBe('limited');
    expect(normalizeFormatName('Pioneer')).toBe('pioneer');
    expect(normalizeFormatName('<script>')).toBeNull();
  });

  it('keeps games we have no format for as other, never Commander or Pauper (ADR-0061)', () => {
    // Our `commander` is Duel Commander, the client's own id included.
    expect(normalizeFormatName('duel-commander')).toBe('commander');
    expect(normalizeFormatName('DuelCommander')).toBe('commander');
    // Regression: PDH was read as 60-card Pauper; multiplayer Commander mixed with Duel Commander.
    for (const label of [
      'pdh',
      'Pauper Commander',
      'EDH',
      'cEDH',
      'commander-multiplayer',
      'Oathbreaker',
      'canadian-highlander',
      'Highlander',
    ])
      expect(normalizeFormatName(label), label).toBe('other');
    expect(normalizeFormatName('Commander Legends')).toBeNull();
    expect(normalizeFormatName('x'.repeat(41))).toBeNull();
    expect(normalizeFormatName(42)).toBeNull();
  });

  it('never names a 100-card game the client called another format by its size (ADR-0061)', () => {
    const legality = catalogue.legality;
    expect(
      detectFormat({ protocolFormat: 'canadian-highlander', deckSize: 100, cards: [], legality }),
    ).toEqual({
      format: 'other',
      source: 'protocol',
      candidates: ['other'],
    });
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

  it('tries the Arena formats and Penny Dreadful only after the paper ones', () => {
    const legality = {
      'Std Card': encodeLegality([
        'standard',
        'pioneer',
        'modern',
        'legacy',
        'vintage',
        'alchemy',
        'historic',
        'timeless',
      ]),
      'A-Rebalanced Card': encodeLegality(['alchemy', 'historic', 'timeless']),
      'Arena Only Card': encodeLegality(['historic', 'timeless']),
      'Cheap Card': encodeLegality(['legacy', 'vintage', 'penny']),
      'Penny Only Card': encodeLegality(['penny']),
    };
    expect(detectFormat({ cards: ['Std Card'], legality }).format).toBe('standard');
    expect(detectFormat({ cards: ['Std Card', 'A-Rebalanced Card'], legality })).toMatchObject({
      format: 'alchemy',
      candidates: ['alchemy', 'historic', 'timeless'],
    });
    expect(detectFormat({ cards: ['Arena Only Card'], legality }).format).toBe('historic');
    expect(detectFormat({ cards: ['Cheap Card'], legality }).format).toBe('legacy');
    expect(detectFormat({ cards: ['Penny Only Card'], legality }).format).toBe('penny');
    expect(detectFormat({ cards: ['Cheap Card'], legality, archetypeFormat: () => 'penny' })).toMatchObject({
      format: 'penny',
      source: 'archetype',
    });
  });

  it('tells Brawl from Commander in a 100-card deck only on archetype evidence', () => {
    const legality = catalogue.legality;
    expect(detectFormat({ deckSize: 100, cards: [], legality })).toEqual({
      format: 'commander',
      source: 'deck-size',
      candidates: ['commander', 'brawl'],
    });
    expect(
      detectFormat({ deckSize: 100, cards: [], legality, archetypeFormat: () => 'brawl' }),
    ).toMatchObject({
      format: 'brawl',
      source: 'archetype',
    });
    expect(
      detectFormat({ deckSize: 100, cards: [], legality, archetypeFormat: () => 'modern' }),
    ).toMatchObject({
      format: 'commander',
      source: 'deck-size',
    });
    const brawlCards = [
      "Sythis, Harvest's Hand",
      'Setessan Champion',
      'Eidolon of Blossoms',
      'Sanctum Weaver',
    ];
    expect(
      detectFormat({
        deckSize: 100,
        cards: brawlCards,
        legality,
        archetypeFormat: (candidates) => classifier.bestFormat(brawlCards, candidates),
      }).format,
    ).toBe('brawl');
  });
});
