import { describe, expect, it } from 'vitest';
import { formatDecklist, parseDecklist } from '../domain/decklist.ts';
import { deckSize } from '../schemas/deck.ts';

describe('parseDecklist', () => {
  it('reads plain lists, "4x" counts and a blank line before the sideboard (MTGO / endstep.cc)', () => {
    const parsed = parseDecklist(
      '4 Lightning Bolt\n4x Goblin Guide\n20 Mountain\n\n2 Pyroblast\n1 Smash to Smithereens',
    );
    expect(parsed.problems).toEqual([]);
    expect(parsed.mainboard).toEqual([
      { name: 'Lightning Bolt', count: 4 },
      { name: 'Goblin Guide', count: 4 },
      { name: 'Mountain', count: 20 },
    ]);
    expect(parsed.sideboard).toEqual([
      { name: 'Pyroblast', count: 2 },
      { name: 'Smash to Smithereens', count: 1 },
    ]);
  });

  it('reads Arena exports with headers, set codes and collector numbers', () => {
    const arena =
      'Deck\n4 Lightning Bolt (M10) 146\n2 Fable of the Mirror-Breaker (NEO) 141\n20 Mountain (SNC) 271\n\nSideboard\n3 Roiling Vortex (ZNR) 156';
    const parsed = parseDecklist(arena);
    expect(parsed.problems).toEqual([]);
    expect(parsed.mainboard.map((e) => e.name)).toEqual([
      'Lightning Bolt',
      'Fable of the Mirror-Breaker',
      'Mountain',
    ]);
    expect(parsed.sideboard).toEqual([{ name: 'Roiling Vortex', count: 3 }]);
  });

  it('merges duplicates, honours "SB:" lines, comments and section keywords', () => {
    const parsed = parseDecklist(
      '// Burn\n# tested list\n2 Shock\n2 Shock\nSB: 2 Pyroblast\nSideboard:\n1 Pyroblast\nMaybeboard\n4 Opt',
    );
    expect(parsed.mainboard).toEqual([{ name: 'Shock', count: 4 }]);
    expect(parsed.sideboard).toEqual([{ name: 'Pyroblast', count: 3 }]);
  });

  it('keeps names with commas, apostrophes and numbers; a bare name counts once', () => {
    const parsed = parseDecklist('1 Ragavan, Nimble Pilferer\n1 Urza’s Saga\nThe One Ring');
    expect(parsed.mainboard).toEqual([
      { name: 'Ragavan, Nimble Pilferer', count: 1 },
      { name: 'Urza’s Saga', count: 1 },
      { name: 'The One Ring', count: 1 },
    ]);
  });

  it('reports bad lines with their numbers instead of guessing', () => {
    const parsed = parseDecklist(`4 Lightning Bolt\n0 Shock\n999 Mountain\n4 ${'x'.repeat(201)}\n4 1234`);
    expect(parsed.mainboard).toEqual([{ name: 'Lightning Bolt', count: 4 }]);
    expect(parsed.problems.map((p) => [p.line, p.code])).toEqual([
      [2, 'count'],
      [3, 'count'],
      [4, 'name'],
      [5, 'name'],
    ]);
  });

  it('round-trips through formatDecklist', () => {
    const deck = parseDecklist('4 Lightning Bolt\n20 Mountain\n\n2 Pyroblast');
    expect(parseDecklist(formatDecklist(deck))).toEqual(deck);
    expect(deckSize(deck.mainboard)).toBe(24);
    expect(formatDecklist({ mainboard: deck.mainboard, sideboard: [] })).not.toContain('Sideboard');
  });
});
