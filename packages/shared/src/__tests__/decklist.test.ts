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

  it('reads an Arena export with its About block: title, commander and companion', () => {
    const parsed = parseDecklist(
      'About\nName Lurrus Burn\n\nCompanion\n1 Lurrus of the Dream-Den (IKO) 226\n\nDeck\n4 Lightning Bolt (M10) 146\n20 Mountain (SNC) 271\n\nSideboard\n2 Pyroblast (ICE) 212',
    );
    expect(parsed.problems).toEqual([]);
    expect(parsed.name).toBe('Lurrus Burn');
    expect(parsed.mainboard).toEqual([
      { name: 'Lightning Bolt', count: 4 },
      { name: 'Mountain', count: 20 },
    ]);
    // A companion starts the game outside the deck: it is a sideboard card.
    expect(parsed.sideboard).toEqual([
      { name: 'Lurrus of the Dream-Den', count: 1 },
      { name: 'Pyroblast', count: 2 },
    ]);
  });

  it('reads Moxfield exports: bracketed set codes, foil marks, counted headers, a Commander section', () => {
    const parsed = parseDecklist(
      "Commander (1)\n1 Atraxa, Praetors' Voice (2X2) 190 *F*\n\nMainboard (3)\n1x Sol Ring [C21]\n2 Island\n\nSideboard (1)\n1x Swords to Plowshares [STA]",
    );
    expect(parsed.problems).toEqual([]);
    expect(parsed.commander).toBe(true);
    expect(parsed.mainboard).toEqual([
      { name: "Atraxa, Praetors' Voice", count: 1 },
      { name: 'Sol Ring', count: 1 },
      { name: 'Island', count: 2 },
    ]);
    expect(parsed.sideboard).toEqual([{ name: 'Swords to Plowshares', count: 1 }]);
  });

  it('reads grouped exports: card-type headings and the blank lines between them stay in the main deck', () => {
    const parsed = parseDecklist(
      '// Izzet Prowess\nFormat: Modern\nCreatures (4)\n4 Monastery Swiftspear\n\nInstants (4)\n4 Lightning Bolt\n\nLands (2)\n2 Island\n\n// Sideboard\n3 Spell Pierce',
    );
    expect(parsed.problems).toEqual([]);
    expect(parsed.name).toBe('Izzet Prowess');
    expect(parsed.formatLabel).toBe('Modern');
    expect(parsed.mainboard.map((e) => e.name)).toEqual(['Monastery Swiftspear', 'Lightning Bolt', 'Island']);
    expect(parsed.sideboard).toEqual([{ name: 'Spell Pierce', count: 3 }]);
  });

  it('takes the title from a "Name:" header first, and never from a comment after the cards', () => {
    expect(parseDecklist('Deck name: Mono Red\n// Burn\n4 Lightning Bolt').name).toBe('Mono Red');
    expect(parseDecklist('4 Lightning Bolt\n// late comment').name).toBeUndefined();
    expect(parseDecklist(`Title: ${'x'.repeat(200)}\n1 Shock`).name).toHaveLength(120);
    // "SB:" lines and "1x" counts in an MTGO-style list (a card name with a colon is still a card).
    const mtgo = parseDecklist('1x Circle of Protection: Red\nSB: 1x Pyroblast');
    expect(mtgo.mainboard).toEqual([{ name: 'Circle of Protection: Red', count: 1 }]);
    expect(mtgo.sideboard).toEqual([{ name: 'Pyroblast', count: 1 }]);
  });

  it('reads counts and set suffixes token by token, never guessing a count or a set code', () => {
    const parsed = parseDecklist(
      [
        '4 x Lightning  Bolt', // spaced "x", a doubled space inside the name
        '1 Xenagos, the Reveler', // a name starting with "x" is not a count marker
        '2 x', // the card is called "x": nothing after the marker
        '12345 Island', // five digits: not a count, the whole line is the name
        '1 Opt [M10] (M10)', // a bracket before the parenthesised set stays in the name
        '1 Fire (ABC) 12 (DEF)', // only the last set code is a suffix
        '1 Shock (M21) 159 [M21] *F*', // every suffix, in export order
      ].join('\n'),
    );
    expect(parsed.problems).toEqual([]);
    expect(parsed.mainboard).toEqual([
      { name: 'Lightning Bolt', count: 4 },
      { name: 'Xenagos, the Reveler', count: 1 },
      { name: 'x', count: 2 },
      { name: '12345 Island', count: 1 },
      { name: 'Opt [M10]', count: 1 },
      { name: 'Fire (ABC) 12', count: 1 },
      { name: 'Shock', count: 1 },
    ]);
  });

  it('stays linear on hostile whitespace (CodeQL js/polynomial-redos)', () => {
    const run = ' '.repeat(50_000);
    // U+2028 is a line terminator inside a line: the old patterns backtracked quadratically
    // (a 20 000-space line blocked the dashboard for ~14 s). The bound is loose on purpose.
    const lines = [
      `deck${run}x`,
      `other${run}x`,
      `name:${run}\u2028`,
      `name ${run}\u2028`,
      `4 Bolt${run}\u2028`,
      `4${run}Bolt`,
    ];
    for (const line of lines) {
      const start = performance.now();
      parseDecklist(line);
      expect(performance.now() - start, JSON.stringify(line.slice(0, 6))).toBeLessThan(1000);
    }
    expect(parseDecklist(`4${run}Bolt`).mainboard).toEqual([{ name: 'Bolt', count: 4 }]);
    expect(parseDecklist(`Sideboard${run}(15)${run}:\n1 Opt`).sideboard).toEqual([{ name: 'Opt', count: 1 }]);
  });
});
