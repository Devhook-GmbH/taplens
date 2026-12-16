import { archetypeFormat, type Deck, type Match, MetagameClassifier } from '@taplens/shared';
import { describe, expect, it, vi } from 'vitest';
import { seedCatalogue } from '../metagame/seed';
import { captureClientDeck, recognizeLive, suggestSideboard } from './client-deck-service';

const classifier = new MetagameClassifier(seedCatalogue);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TS = '2026-12-01T10:00:00.000Z';
const EPHEMERATE = [
  { name: 'Ephemerate', count: 4 },
  { name: 'Mulldrifter', count: 4 },
  { name: 'Augur of Bolas', count: 4 },
  { name: 'Archaeomancer', count: 4 },
  { name: 'Glacial Floodplain', count: 4 },
  { name: 'Island', count: 40 },
];
const repo = (decks: Deck[] = []) => ({
  list: vi.fn(async () => decks),
  save: vi.fn(async (deck: Deck) => {
    decks.push(deck);
  }),
});
let n = 0;
const deps = (decks = repo()) => ({
  catalogue: seedCatalogue,
  classifier,
  decks,
  now: () => new Date('2026-12-15T12:00:00.000Z'),
  newId: () => id(500 + ++n),
});

describe('captureClientDeck', () => {
  it('detects the format from the deck’s own cards, names it after its archetype and saves it', async () => {
    const decks = repo();
    const { result, savedId } = await captureClientDeck(
      { format: 'other', mainboard: EPHEMERATE, sideboard: [{ name: 'Prismatic Strands', count: 3 }] },
      deps(decks),
    );
    expect(result).toMatchObject({
      name: 'Azorius Ephemerate',
      format: 'pauper',
      badge: { kind: 'synced' },
      link: 'detected',
      mainboard: EPHEMERATE,
    });
    expect(savedId).toBe(result?.deckId);
    expect(decks.save).toHaveBeenCalledOnce();
    // The same list again: the same deck, nothing saved.
    const again = await captureClientDeck(
      { format: 'pauper', mainboard: EPHEMERATE, sideboard: [] },
      deps(decks),
    );
    expect(again.result?.deckId).toBe(result?.deckId);
    expect(again.savedId).toBeUndefined();
  });

  it('rejects anything that is not a bounded card list', async () => {
    for (const raw of [
      null,
      { format: 'pauper', mainboard: [], sideboard: [] },
      { format: 'x', mainboard: EPHEMERATE, sideboard: [] },
      { format: 'pauper', mainboard: EPHEMERATE, sideboard: [], extra: 1 },
    ])
      expect((await captureClientDeck(raw, deps())).result).toBeNull();
  });
});

describe('recognizeLive', () => {
  const saved: Deck = {
    id: id(1),
    name: 'Flicker',
    format: 'pauper',
    mainboard: EPHEMERATE,
    sideboard: [],
    createdAt: TS,
    updatedAt: TS,
    origin: 'synced',
  };
  const seen = [
    { name: 'Ephemerate', count: 2 },
    { name: 'Mulldrifter', count: 1 },
    { name: 'Augur of Bolas', count: 1 },
    { name: 'Archaeomancer', count: 1 },
  ];

  it('finds the saved deck the cards seen match, a revision, or a close variant', async () => {
    expect(await recognizeLive({ format: 'pauper', cards: seen }, { decks: repo([saved]) })).toMatchObject({
      deckId: id(1),
      badge: { kind: 'synced' },
      link: 'exact',
    });
    const revised: Deck = {
      ...saved,
      origin: 'imported',
      revisions: [
        {
          id: id(2),
          added: [{ name: 'Counterspell', count: 2 }],
          removed: [{ name: 'Island', count: 2 }],
          createdAt: TS,
        },
      ],
    };
    const withCounter = [...seen, { name: 'Counterspell', count: 2 }];
    expect(
      await recognizeLive({ format: 'pauper', cards: withCounter }, { decks: repo([revised]) }),
    ).toMatchObject({
      revisionId: id(2),
      badge: { kind: 'revision', added: 2, removed: 2 },
    });
    const variant = await recognizeLive(
      { format: 'pauper', cards: [...seen, { name: 'Prismatic Strands', count: 1 }] },
      { decks: repo([{ ...saved, origin: 'imported' }]) },
    );
    expect(variant).toMatchObject({ link: 'variant', badge: { kind: 'revision', added: 1, removed: 0 } });
  });

  it('never matches a partial detected deck, too little evidence or a bad input', async () => {
    expect(
      await recognizeLive(
        { format: 'pauper', cards: seen },
        { decks: repo([{ ...saved, origin: 'detected' }]) },
      ),
    ).toBeNull();
    expect(
      await recognizeLive({ format: 'pauper', cards: seen.slice(0, 1) }, { decks: repo([saved]) }),
    ).toBeNull();
    expect(await recognizeLive({ cards: seen }, { decks: repo([saved]) })).toBeNull();
  });
});

describe('suggestSideboard', () => {
  const plan = { in: [{ name: 'Prismatic Strands', count: 2 }], out: [{ name: 'Preordain', count: 2 }] };
  const other = { in: [{ name: 'Pyroblast', count: 2 }], out: [{ name: 'Ponder', count: 2 }] };
  const match = (i: number, over: Partial<Match> = {}, sided = plan): Match => ({
    id: id(100 + i),
    startedAt: `2026-12-0${i}T10:00:00.000Z`,
    format: 'pauper',
    deckId: id(1),
    games: [
      {
        number: 1,
        onThePlay: true,
        opponentCardsSeen: ['Goblin Bushwhacker', 'Fireblast', 'Chain Lightning'],
      },
      { number: 2, onThePlay: false, opponentCardsSeen: [], sideboardPlan: sided },
    ],
    ...over,
  });
  const base = (over: Partial<Parameters<typeof suggestSideboard>[1]> = {}) => ({
    decks: repo([
      {
        id: id(1),
        name: 'Flicker',
        format: 'pauper',
        archetypeId: 'pauper-azorius-ephemerate',
        mainboard: EPHEMERATE,
        sideboard: [],
        createdAt: TS,
        updatedAt: TS,
      },
      {
        id: id(9),
        name: 'Flicker v2',
        format: 'pauper',
        archetypeId: 'pauper-azorius-ephemerate',
        mainboard: EPHEMERATE,
        sideboard: [],
        createdAt: TS,
        updatedAt: TS,
      },
    ]),
    guides: { find: vi.fn(async () => undefined) },
    matches: {
      list: vi.fn(async () => [
        match(1),
        match(2, { deckId: id(9) }),
        match(3, { opponentArchetypeId: 'pauper-affinity' }),
      ]),
    },
    classifier,
    formatOf: (archetypeId: string) => archetypeFormat(seedCatalogue, archetypeId),
    activeDeckId: async () => '',
    ...over,
  });

  it('remembers the matchup strictly: this deck (and its saved copies), its format, that archetype', async () => {
    const tuned = {
      id: id(10),
      name: 'Flicker (other sideboard)',
      format: 'pauper' as const,
      archetypeId: 'pauper-azorius-ephemerate',
      mainboard: EPHEMERATE,
      sideboard: [{ name: 'Hydroblast', count: 3 }],
      createdAt: TS,
      updatedAt: TS,
    };
    const deps = base();
    deps.decks = repo([...(await deps.decks.list()), tuned]);
    deps.matches = {
      list: vi.fn(async () => [
        match(1),
        match(2, { deckId: id(9) }), // a saved copy of the same deck (same cards): the same deck
        match(3, { opponentArchetypeId: 'pauper-affinity' }), // another matchup
        match(4, { deckId: id(10) }, other), // another tuning of the main deck: its own memory
        match(5, { format: 'modern' }, other), // another format
      ]),
    };
    const suggestion = await suggestSideboard(
      { deckId: id(1), opponentArchetypeId: 'pauper-kuldotha-red' },
      deps,
    );
    expect(suggestion.guide).toBeNull();
    expect(suggestion.learned).toEqual({
      matches: 2,
      in: [{ name: 'Prismatic Strands', count: 2, matches: 2 }],
      out: [{ name: 'Preordain', count: 2, matches: 2 }],
    });
    // The other tuning has its own memory, learnt from its own match only.
    expect(
      (await suggestSideboard({ deckId: id(10), opponentArchetypeId: 'pauper-kuldotha-red' }, deps)).learned
        ?.in,
    ).toEqual([{ name: 'Pyroblast', count: 2, matches: 1 }]);
  });

  it('takes the format from the archetype, else the deck; unknown format ⇒ no memory', async () => {
    const formatOf = vi.fn(() => undefined);
    const fromDeck = await suggestSideboard(
      { deckId: id(1), opponentArchetypeId: 'pauper-kuldotha-red' },
      base({ formatOf }),
    );
    expect(formatOf).toHaveBeenCalledWith('pauper-kuldotha-red');
    expect(fromDeck.learned?.matches).toBe(2);
    const unknown = await suggestSideboard(
      { deckId: id(77), opponentArchetypeId: 'pauper-kuldotha-red' },
      base({ formatOf }),
    );
    expect(unknown.learned).toBeNull();
    const modern = await suggestSideboard(
      { deckId: id(1), opponentArchetypeId: 'pauper-kuldotha-red' },
      base({ formatOf: () => 'modern' }),
    );
    expect(modern.learned).toBeNull();
  });

  it('returns the saved guide, falls back to the popup deck, and nothing without a deck or input', async () => {
    const guide = {
      id: id(7),
      deckId: id(1),
      opponentArchetypeId: 'pauper-kuldotha-red',
      plan,
      notes: '',
      updatedAt: TS,
    };
    const deps = base({ guides: { find: vi.fn(async () => guide) }, activeDeckId: async () => id(1) });
    expect(
      (await suggestSideboard({ deckId: null, opponentArchetypeId: 'pauper-kuldotha-red' }, deps)).guide,
    ).toEqual(guide);
    const none = base({ activeDeckId: () => Promise.reject(new Error('storage')) });
    expect(
      await suggestSideboard({ deckId: null, opponentArchetypeId: 'pauper-kuldotha-red' }, none),
    ).toEqual({ guide: null, learned: null });
    expect(await suggestSideboard({ opponentArchetypeId: 1 }, base())).toEqual({
      guide: null,
      learned: null,
    });
  });
});
