import { describe, expect, it } from 'vitest';
import { analyzeDecklist, MAX_CANDIDATES } from '../domain/deck-text-analysis.ts';
import { encodeLegality } from '../metagame/legality.ts';

const legality = {
  'Lightning Bolt': encodeLegality([
    'modern',
    'legacy',
    'vintage',
    'pauper',
    'premodern',
    'timeless',
    'penny',
  ]),
  'Goblin Guide': encodeLegality(['modern', 'legacy', 'vintage', 'timeless']),
  'Monastery Swiftspear': encodeLegality([
    'pioneer',
    'modern',
    'legacy',
    'vintage',
    'pauper',
    'historic',
    'timeless',
  ]),
  'Sol Ring': encodeLegality(['commander', 'vintage']),
  Fireblast: encodeLegality(['legacy', 'vintage', 'pauper', 'premodern', 'timeless']),
};
const lines = (entries: readonly (readonly [number, string])[]) =>
  entries.map(([n, c]) => `${n} ${c}`).join('\n');

describe('analyzeDecklist (smart import)', () => {
  it('finds the title, section sizes and the narrowest format every card is legal in', () => {
    const analysis = analyzeDecklist(
      `About\nName Burn\n\nDeck\n${lines([
        [4, 'Lightning Bolt'],
        [4, 'Goblin Guide'],
        [52, 'Mountain'],
      ])}\n\nSideboard\n3 Smash to Smithereens`,
      legality,
    );
    expect(analysis).toMatchObject({ name: 'Burn', mainboard: 60, sideboard: 3, problems: 0 });
    expect(analysis.format).toBe('modern');
    expect(analysis.source).toBe('legality');
    expect(analysis.candidates).toEqual(['modern', 'legacy', 'vintage', 'timeless']);
  });

  it('says Pauper when enough known cards are all commons', () => {
    const analysis = analyzeDecklist(
      lines([
        [4, 'Lightning Bolt'],
        [4, 'Monastery Swiftspear'],
        [4, 'Fireblast'],
        [4, 'Chain Lightning'],
        [44, 'Mountain'],
      ]),
      { ...legality, 'Chain Lightning': encodeLegality(['legacy', 'vintage', 'pauper', 'premodern']) },
    );
    expect(analysis.format).toBe('pauper');
    expect(analysis.candidates[0]).toBe('pauper');
    expect(analysis.candidates.length).toBeLessThanOrEqual(MAX_CANDIDATES);
  });

  it('reads 100-card singleton decks (or a Commander section) as Commander, 40-card decks as Limited', () => {
    const singleton = Array.from(
      { length: 99 },
      (_, i) => `1 Card ${String.fromCharCode(65 + (i % 26))}${i}`,
    );
    expect(analyzeDecklist(['1 Sol Ring', ...singleton].join('\n'), legality)).toMatchObject({
      format: 'commander',
      source: 'deck-size',
      mainboard: 100,
    });
    expect(analyzeDecklist("Commander\n1 Atraxa, Praetors' Voice\n\nDeck\n1 Sol Ring", legality).format).toBe(
      'commander',
    );
    expect(analyzeDecklist('17 Mountain\n23 Shock', legality)).toMatchObject({
      format: 'limited',
      source: 'deck-size',
    });
  });

  it('trusts a "Format:" header and keeps the legality candidates as alternatives', () => {
    const analysis = analyzeDecklist(
      'Format: Legacy\n4 Lightning Bolt\n4 Goblin Guide\n52 Mountain',
      legality,
    );
    expect(analysis.format).toBe('legacy');
    expect(analysis.source).toBe('header');
    expect(analysis.candidates).toEqual(['legacy', 'modern', 'vintage', 'timeless']);
  });

  it('says nothing without evidence and counts unreadable lines', () => {
    expect(analyzeDecklist('', legality)).toEqual({
      mainboard: 0,
      sideboard: 0,
      problems: 0,
      format: 'other',
      source: null,
      candidates: ['other'],
    });
    expect(analyzeDecklist('4 Unknown Card\n56 Mountain\n0 Shock', legality)).toMatchObject({
      format: 'other',
      source: null,
      problems: 1,
    });
  });
});
