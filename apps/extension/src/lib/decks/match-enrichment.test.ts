import { type Deck, type Match, MatchSchema, MetagameClassifier } from '@taplens/shared';
import { describe, expect, it } from 'vitest';
import { seedCatalogue } from '../metagame/seed';
import { enrichCompletedMatch } from './match-enrichment';

const TS = '2026-12-01T10:00:00.000Z';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const classifier = new MetagameClassifier(seedCatalogue);
const base = {
  catalogue: seedCatalogue,
  classifier,
  now: () => new Date('2026-12-14T12:00:00.000Z'),
  newId: () => id(900),
};

const burnCards = [
  { name: 'Goblin Guide', count: 2 },
  { name: 'Lava Spike', count: 1 },
  { name: 'Rift Bolt', count: 1 },
  { name: 'Boros Charm', count: 1 },
  { name: 'Skewer the Critics', count: 1 },
  { name: 'Mountain', count: 3 },
];
const burn: Deck = {
  id: id(1),
  name: 'My Burn',
  format: 'modern',
  mainboard: [
    { name: 'Goblin Guide', count: 4 },
    { name: 'Lava Spike', count: 4 },
    { name: 'Rift Bolt', count: 4 },
    { name: 'Boros Charm', count: 4 },
    { name: 'Skewer the Critics', count: 4 },
    { name: 'Lightning Bolt', count: 4 },
    { name: 'Mountain', count: 20 },
  ],
  sideboard: [],
  createdAt: TS,
  updatedAt: TS,
};
const match = (overrides: Partial<Match> = {}, own = burnCards): Match => ({
  id: id(100),
  startedAt: TS,
  format: 'other',
  games: [
    {
      number: 1,
      onThePlay: true,
      result: 'win',
      opponentCardsSeen: ['Counterspell', 'Island'],
      ownCardsSeen: own,
    },
  ],
  result: 'win',
  ...overrides,
});

describe('enrichCompletedMatch', () => {
  it('infers the format from legality when the client gave none, and recognises the saved deck', () => {
    const out = enrichCompletedMatch(match(), { ...base, activeDeck: undefined, decks: [burn] });
    expect(out.match).toMatchObject({ deckId: burn.id, deckLink: 'exact' });
    expect(['modern', 'legacy', 'vintage']).toContain(out.match.format);
    expect(out.match.formatSource).toMatch(/legality|archetype/);
    expect(out.deck).toBeUndefined();
    expect(MatchSchema.parse(out.match)).toEqual(out.match);
  });

  it('keeps a format the client or deck size already gave', () => {
    const out = enrichCompletedMatch(match({ format: 'pauper', formatSource: 'protocol' }), {
      ...base,
      activeDeck: undefined,
      decks: [],
    });
    expect(out.match).toMatchObject({ format: 'pauper', formatSource: 'protocol' });
  });

  it('never infers another format for a game the client named and we do not support (ADR-0061)', () => {
    // Canadian Highlander, PDH…: 'other' from the client is an answer, not a blank to fill.
    const out = enrichCompletedMatch(match({ deckId: burn.id, formatSource: 'protocol' }), {
      ...base,
      activeDeck: undefined,
      decks: [burn],
    });
    expect(out.match).toMatchObject({ format: 'other', formatSource: 'protocol' });
  });

  it('catalogues an unknown deck, named after the archetype its own cards point to', () => {
    const out = enrichCompletedMatch(match({ format: 'modern', formatSource: 'protocol' }), {
      ...base,
      activeDeck: undefined,
      decks: [],
    });
    expect(out.deck).toMatchObject({
      id: id(900),
      origin: 'detected',
      name: 'Burn',
      archetypeId: 'modern-burn',
      format: 'modern',
    });
    expect(out.match).toMatchObject({ deckId: id(900), deckLink: 'detected' });
  });

  it('with an active deck: links it as chosen, recording a revision for 1–4 new copies', () => {
    const own = [...burnCards, { name: 'Searing Blaze', count: 2 }];
    const out = enrichCompletedMatch(match({ format: 'modern' }, own), {
      ...base,
      activeDeck: burn,
      decks: [],
    });
    expect(out.match).toMatchObject({ deckId: burn.id, deckLink: 'manual', deckRevisionId: id(900) });
    expect(out.deck?.revisions?.[0]?.added).toEqual([{ name: 'Searing Blaze', count: 2 }]);
  });

  it('with an active deck that does not fit (or too little seen): still links it, nothing else', () => {
    const games = [
      { number: 1, onThePlay: true, opponentCardsSeen: [], ownCardsSeen: [{ name: 'Island', count: 4 }] },
    ];
    const out = enrichCompletedMatch(match({ games }), { ...base, activeDeck: burn, decks: [] });
    expect(out.match).toMatchObject({
      deckId: burn.id,
      deckLink: 'manual',
      format: 'modern',
      formatSource: 'deck',
    });
    expect(out.deck).toBeUndefined();
  });

  it('leaves a match that already names its deck alone, and does nothing on too little evidence', () => {
    const named = match({ format: 'modern', deckId: id(5), opponentArchetypeId: 'modern-burn' });
    expect(enrichCompletedMatch(named, { ...base, activeDeck: undefined, decks: [burn] }).match).toBe(named);
    const thin = enrichCompletedMatch(match({ format: 'modern' }, [{ name: 'Goblin Guide', count: 1 }]), {
      ...base,
      activeDeck: undefined,
      decks: [burn],
    });
    expect(thin.match.deckId).toBeUndefined();
    expect(thin.deck).toBeUndefined();
  });

  it('keeps the deck the game client linked during the match, and takes its format', () => {
    const linked = match({ deckId: burn.id, deckLink: 'variant' });
    const out = enrichCompletedMatch(linked, { ...base, activeDeck: undefined, decks: [burn] });
    expect(out.deck).toBeUndefined();
    expect(out.match).toMatchObject({
      deckId: burn.id,
      deckLink: 'variant',
      format: 'modern',
      formatSource: 'deck',
    });
    // The popup deck never overrides it.
    const other = { ...burn, id: id(2), name: 'Other' };
    expect(
      enrichCompletedMatch(linked, { ...base, activeDeck: other, decks: [burn, other] }).match.deckId,
    ).toBe(burn.id);
  });

  it('files the match under the top estimate unless the player set an archetype (ADR-0033)', () => {
    const cards = ['Goblin Guide', 'Lava Spike', 'Rift Bolt', 'Boros Charm'];
    const burnGames = (over: Partial<Match> = {}) =>
      match({
        format: 'modern',
        deckId: id(5),
        games: [{ number: 1, onThePlay: true, result: 'loss', opponentCardsSeen: cards }],
        ...over,
      });
    const [top] = classifier.estimate(cards, 1, { format: 'modern' });
    expect(top).toBeDefined();
    // Dismissed, ignored or the tab closed: the saved match already names the estimate.
    expect(
      enrichCompletedMatch(burnGames(), { ...base, activeDeck: undefined, decks: [] }).match,
    ).toMatchObject({
      opponentArchetypeId: top?.archetypeId,
    });
    // The player's choice (during the match, or "Other") is never replaced.
    for (const chosen of ['modern-amulet-titan', 'other'])
      expect(
        enrichCompletedMatch(burnGames({ opponentArchetypeId: chosen }), {
          ...base,
          activeDeck: undefined,
          decks: [],
        }).match.opponentArchetypeId,
      ).toBe(chosen);
    // No estimate (no known card): left unattributed.
    const unknown = burnGames({
      games: [{ number: 1, onThePlay: true, result: 'loss', opponentCardsSeen: ['Not A Real Card'] }],
    });
    expect(
      enrichCompletedMatch(unknown, { ...base, activeDeck: undefined, decks: [] }).match.opponentArchetypeId,
    ).toBeUndefined();
  });
});
