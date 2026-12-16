import type { Deck, Match } from '@taplens/shared';
import { describe, expect, it } from 'vitest';
import { importDeck, withActiveDeck } from './deck-service';

const deps = {
  now: () => new Date('2026-12-13T22:00:00.000Z'),
  newId: () => '00000000-0000-4000-8000-0000000000d1',
};

describe('importDeck', () => {
  it('names the deck from the pasted list when the name field is left empty', () => {
    const named = importDeck(
      { name: '  ', format: 'modern', text: 'About\nName Izzet Prowess\n\nDeck\n4 Opt' },
      deps,
    );
    expect(named.ok && named.deck.name).toBe('Izzet Prowess');
    const unnamed = importDeck({ name: '', format: 'modern', text: '4 Opt' }, deps);
    expect(unnamed.ok && unnamed.deck.name).toBe('Deck');
  });

  it('turns a pasted list into a valid deck', () => {
    const result = importDeck(
      { name: '  Mono Red  ', format: 'pauper', text: '4 Lightning Bolt\n20 Mountain\n\n2 Pyroblast' },
      deps,
    );
    expect(result).toEqual({
      ok: true,
      deck: {
        id: '00000000-0000-4000-8000-0000000000d1',
        name: 'Mono Red',
        format: 'pauper',
        mainboard: [
          { name: 'Lightning Bolt', count: 4 },
          { name: 'Mountain', count: 20 },
        ],
        sideboard: [{ name: 'Pyroblast', count: 2 }],
        createdAt: '2026-12-13T22:00:00.000Z',
        updatedAt: '2026-12-13T22:00:00.000Z',
      },
    });
  });

  it('reports line problems, empty lists and falls back on unknown formats and blank names', () => {
    expect(importDeck({ name: 'x', format: 'modern', text: '0 Shock' }, deps)).toMatchObject({
      ok: false,
      reason: 'invalid',
      problems: [{ line: 1, code: 'count' }],
    });
    expect(importDeck({ name: 'x', format: 'modern', text: '\n// only comments\n' }, deps)).toEqual({
      ok: false,
      reason: 'empty',
      problems: [],
    });
    expect(
      importDeck({ name: 'x', format: 'pauper', text: '1 Opt', archetypeId: 'pauper-dimir-terror' }, deps),
    ).toMatchObject({ ok: true, deck: { archetypeId: 'pauper-dimir-terror' } });
    const fallback = importDeck({ name: '   ', format: 'oathbreaker', text: '1 Opt' }, deps);
    expect(fallback).toMatchObject({ ok: true, deck: { name: 'Deck', format: 'other' } });
    const tooBig = importDeck(
      {
        name: 'x',
        format: 'modern',
        text: Array.from({ length: 31 }, (_, i) => `SB: 1 Card ${i}`)
          .concat('1 Opt')
          .join('\n'),
      },
      deps,
    );
    expect(tooBig).toEqual({ ok: false, reason: 'invalid', problems: [] }); // sideboard over 30 entries
  });
});

describe('withActiveDeck', () => {
  const match: Match = {
    id: '00000000-0000-4000-8000-000000000001',
    startedAt: '2026-12-13T21:00:00.000Z',
    format: 'other',
    games: [],
  };
  const deck = { id: '00000000-0000-4000-8000-0000000000d1', format: 'pauper' } as Deck;

  it('links the selected deck and takes its format when the client did not report one', () => {
    expect(withActiveDeck(match, deck)).toMatchObject({ deckId: deck.id, format: 'pauper' });
    expect(withActiveDeck({ ...match, format: 'modern' }, deck)).toMatchObject({
      deckId: deck.id,
      format: 'modern',
    });
  });

  it('records the revision the player plays now (a synced deck that changed)', () => {
    const current = '00000000-0000-4000-8000-0000000000e1';
    expect(withActiveDeck(match, { ...deck, currentRevisionId: current })).toMatchObject({
      deckId: deck.id,
      deckRevisionId: current,
    });
    expect(withActiveDeck(match, deck)).not.toHaveProperty('deckRevisionId');
  });

  it('leaves the match alone without a deck or when it already names one', () => {
    expect(withActiveDeck(match, undefined)).toBe(match);
    const named = { ...match, deckId: '00000000-0000-4000-8000-0000000000ff' };
    expect(withActiveDeck(named, deck)).toBe(named);
  });
});
