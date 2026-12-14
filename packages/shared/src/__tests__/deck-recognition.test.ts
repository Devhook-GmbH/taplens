import { describe, expect, it } from 'vitest';
import { currentList, revisionList } from '../domain/deck-lists.ts';
import {
  applyRecognition,
  detectedDeckName,
  MAX_VARIANT_CHANGES,
  mergeObserved,
  observedMainDeck,
  recognizeDeck,
} from '../domain/deck-recognition.ts';
import { deckRevisionStats } from '../domain/stats.ts';
import type { CardEntry } from '../schemas/card.ts';
import { type Deck, DeckSchema, MAX_DECK_REVISIONS } from '../schemas/deck.ts';
import { type Match, MatchSchema } from '../schemas/match.ts';

const TS = '2026-12-01T10:00:00.000Z';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const e = (name: string, count: number): CardEntry => ({ name, count });

const burn: Deck = {
  id: id(1),
  name: 'Burn',
  format: 'modern',
  mainboard: [
    e('Goblin Guide', 4),
    e('Monastery Swiftspear', 4),
    e('Lightning Bolt', 4),
    e('Lava Spike', 4),
    e('Rift Bolt', 4),
    e('Boros Charm', 4),
    e('Skewer the Critics', 4),
    e('Mountain', 20),
  ],
  sideboard: [e('Smash to Smithereens', 3)],
  createdAt: TS,
  updatedAt: TS,
};
const tron: Deck = {
  ...burn,
  id: id(2),
  name: 'Tron',
  mainboard: [
    e("Urza's Tower", 4),
    e("Urza's Mine", 4),
    e("Urza's Power Plant", 4),
    e('Karn Liberated', 4),
    e('Forest', 4),
  ],
};
const seenBurn = [
  e('Goblin Guide', 2),
  e('Lightning Bolt', 1),
  e('Lava Spike', 1),
  e('Boros Charm', 1),
  e('Mountain', 3),
];

const match = (overrides: Partial<Match> = {}): Match => ({
  id: id(100),
  startedAt: TS,
  format: 'modern',
  games: [{ number: 1, onThePlay: true, result: 'win', opponentCardsSeen: [], ownCardsSeen: seenBurn }],
  result: 'win',
  ...overrides,
});
const deps = { now: () => new Date('2026-12-14T12:00:00.000Z'), newId: () => id(900) };

describe('own-deck recognition', () => {
  it('needs enough evidence (basic lands do not count)', () => {
    expect(recognizeDeck([e('Goblin Guide', 2), e('Mountain', 10)], [burn])).toEqual({
      kind: 'insufficient',
    });
  });

  it('attaches the saved deck on an exact match, tolerant of spelling', () => {
    const r = recognizeDeck([...seenBurn, e('GOBLIN GUIDE', 1)], [tron, burn], 'modern');
    expect(r).toMatchObject({ kind: 'exact', deck: { id: burn.id } });
  });

  it('records 1–4 changed copies as a variant with the card diff', () => {
    const seen = [...seenBurn, e('Play with Fire', 2)];
    const r = recognizeDeck(seen, [burn, tron], 'modern');
    expect(r).toEqual({
      kind: 'variant',
      deck: burn,
      added: [e('Play with Fire', 2)],
    });
  });

  it('treats more than four changes, or a different format, as an unknown deck', () => {
    const many = [...seenBurn, e('Play with Fire', 3), e('Fireblast', 2)];
    expect(recognizeDeck(many, [burn], 'modern').kind).toBe('unknown');
    expect(recognizeDeck(seenBurn, [burn], 'pauper').kind).toBe('unknown');
    expect(recognizeDeck(seenBurn, [], 'modern').kind).toBe('unknown');
    expect(MAX_VARIANT_CHANGES).toBe(4);
  });

  it('re-uses an existing revision when the same variant is played again', () => {
    const revision = {
      id: id(50),
      added: [e('Play with Fire', 2)],
      removed: [e('Rift Bolt', 2)],
      createdAt: TS,
    };
    const deck = { ...burn, revisions: [revision] };
    const seen = [...seenBurn, e('Play with Fire', 1)];
    expect(recognizeDeck(seen, [deck], 'modern')).toMatchObject({ kind: 'exact', revisionId: revision.id });
    const plain = { ...burn, revisions: [{ ...revision, removed: [] }] };
    expect(recognizeDeck([...seenBurn, e('Play with Fire', 2)], [plain], 'modern')).toMatchObject({
      kind: 'exact',
      revisionId: revision.id,
    });
  });

  it('grows a detected (partial) deck with newly revealed cards instead of duplicating it', () => {
    const detected: Deck = { ...burn, id: id(3), origin: 'detected', mainboard: seenBurn };
    const seen = [
      ...seenBurn,
      e('Rift Bolt', 2),
      e('Skewer the Critics', 1),
      e('Searing Blaze', 2),
      e('Fireblast', 1),
    ];
    expect(recognizeDeck(seen, [detected], 'modern')).toEqual({
      kind: 'exact',
      deck: detected,
      grow: [e('Fireblast', 1), e('Rift Bolt', 2), e('Searing Blaze', 2), e('Skewer the Critics', 1)],
    });
  });

  it('on a tie between lists, prefers the one the player plays now (current revision of a synced deck)', () => {
    const revision = {
      id: id(51),
      added: [e('Play with Fire', 2)],
      removed: [e('Rift Bolt', 2)],
      createdAt: TS,
    };
    const deck = { ...burn, revisions: [revision] };
    // The cards seen fit both the saved list and the revision equally well.
    expect(recognizeDeck(seenBurn, [deck], 'modern')).not.toHaveProperty('revisionId');
    expect(recognizeDeck(seenBurn, [{ ...deck, currentRevisionId: revision.id }], 'modern')).toMatchObject({
      kind: 'exact',
      revisionId: revision.id,
    });
    expect(currentList({ ...deck, currentRevisionId: revision.id })).toContainEqual(e('Play with Fire', 2));
    expect(currentList({ ...deck, currentRevisionId: id(99) })).toEqual(burn.mainboard);
  });

  it('prefers the more recently updated deck on a tie', () => {
    const copy = { ...burn, id: id(4), updatedAt: '2026-12-10T10:00:00.000Z' };
    expect(recognizeDeck(seenBurn, [burn, copy], 'modern')).toMatchObject({
      kind: 'exact',
      deck: { id: copy.id },
    });
  });
});

describe('applying a recognition', () => {
  it('links an exact match, adopting the deck format when the match had none', () => {
    const out = applyRecognition(match({ format: 'other' }), { kind: 'exact', deck: burn }, seenBurn, deps);
    expect(out.deck).toBeUndefined();
    expect(out.match).toMatchObject({
      deckId: burn.id,
      deckLink: 'exact',
      format: 'modern',
      formatSource: 'deck',
    });
    expect(MatchSchema.parse(out.match)).toEqual(out.match);
  });

  it('creates a revision for a variant, and stops adding past the cap', () => {
    const out = applyRecognition(
      match(),
      { kind: 'variant', deck: burn, added: [e('Play with Fire', 2)] },
      seenBurn,
      deps,
    );
    expect(out.match).toMatchObject({ deckId: burn.id, deckLink: 'variant', deckRevisionId: id(900) });
    expect(out.deck?.revisions).toEqual([
      { id: id(900), added: [e('Play with Fire', 2)], removed: [], createdAt: '2026-12-14T12:00:00.000Z' },
    ]);
    expect(DeckSchema.parse(out.deck)).toEqual(out.deck);
    const full = {
      ...burn,
      revisions: Array.from({ length: MAX_DECK_REVISIONS }, (_, i) => ({
        id: id(200 + i),
        added: [],
        removed: [],
        createdAt: TS,
      })),
    };
    const capped = applyRecognition(
      match(),
      { kind: 'variant', deck: full, added: [e('X', 1)] },
      seenBurn,
      deps,
    );
    expect(capped.deck).toBeUndefined();
    expect(capped.match.deckRevisionId).toBeUndefined();
  });

  it('grows a detected deck and catalogues an unknown one, named after its archetype', () => {
    const detected: Deck = { ...burn, origin: 'detected', mainboard: seenBurn };
    const grown = applyRecognition(
      match(),
      { kind: 'exact', deck: detected, grow: [e('Fireblast', 1)] },
      seenBurn,
      deps,
    );
    expect(grown.deck?.mainboard).toContainEqual(e('Fireblast', 1));
    const created = applyRecognition(match(), { kind: 'unknown' }, seenBurn, {
      ...deps,
      archetype: { id: 'modern-burn', name: 'Burn' },
    });
    expect(created.deck).toMatchObject({
      id: id(900),
      name: 'Burn',
      origin: 'detected',
      archetypeId: 'modern-burn',
      format: 'modern',
    });
    expect(created.match).toMatchObject({ deckId: id(900), deckLink: 'detected' });
    expect(DeckSchema.parse(created.deck)).toEqual(created.deck);
  });

  it('keeps the link kind of the active deck and leaves insufficient evidence alone', () => {
    const out = applyRecognition(match({ deckRevisionId: id(77) }), { kind: 'exact', deck: burn }, seenBurn, {
      ...deps,
      linkAs: 'manual',
    });
    expect(out.match.deckLink).toBe('manual');
    expect(out.match.deckRevisionId).toBeUndefined();
    const m = match();
    expect(applyRecognition(m, { kind: 'insufficient' }, [], deps).match).toBe(m);
  });
});

describe('helpers', () => {
  it('applies a revision to the list, merges observations and names detected decks', () => {
    const list = revisionList(burn, {
      id: id(5),
      added: [e('Play with Fire', 2)],
      removed: [e('Rift Bolt', 4)],
      createdAt: TS,
    });
    expect(list.find((x) => x.name === 'Rift Bolt')).toBeUndefined();
    expect(list).toContainEqual(e('Play with Fire', 2));
    expect(mergeObserved([e('A', 1)], [e('a', 3), e('B', 1)])).toEqual([e('A', 3), e('B', 1)]);
    expect(detectedDeckName([e('Mountain', 9), e('Lava Spike', 2), e('Goblin Guide', 3)])).toBe(
      'Goblin Guide / Lava Spike',
    );
    expect(detectedDeckName([e('Island', 3)])).toBe('Deck');
    expect(observedMainDeck(match())).toEqual(seenBurn);
    expect(observedMainDeck(match({ games: [] }))).toEqual([]);
  });

  it('reports win rate per revision with the difference versus the base list', () => {
    const deck = {
      ...burn,
      revisions: [
        { id: id(60), added: [e('Play with Fire', 2)], removed: [e('Rift Bolt', 2)], createdAt: TS },
      ],
    };
    const matches = [
      match({ id: id(101), deckId: burn.id, result: 'win' }),
      match({ id: id(102), deckId: burn.id, result: 'loss' }),
      match({ id: id(103), deckId: burn.id, deckRevisionId: id(60), result: 'win' }),
      match({ id: id(104), deckId: burn.id, deckRevisionId: id(60), result: 'win' }),
      match({ id: id(105), deckId: burn.id, deckRevisionId: id(999), result: 'draw' }),
      match({ id: id(106), deckId: tron.id, result: 'win' }),
      match({ id: id(107), deckId: burn.id, result: undefined }),
    ];
    const [base, revision] = deckRevisionStats(deck, matches);
    expect(base).toMatchObject({
      revisionId: null,
      record: { wins: 1, losses: 1, draws: 1, winRate: 0.5 },
      delta: null,
    });
    expect(revision).toMatchObject({ revisionId: id(60), record: { wins: 2, winRate: 1 }, delta: 0.5 });
    expect(deckRevisionStats(tron, [])).toEqual([
      {
        revisionId: null,
        added: [],
        removed: [],
        record: { wins: 0, losses: 0, draws: 0, winRate: null },
        delta: null,
      },
    ]);
  });
});
