import {
  archetypeFormat,
  type Deck,
  type Match,
  MetagameClassifier,
  type SideboardGuide,
} from '@taplens/shared';
import { describe, expect, it, vi } from 'vitest';
import { seedCatalogue } from '../metagame/seed';
import {
  captureClientDeck,
  forgetLiveSwap,
  type LiveSwapStorage,
  listDeckMatchups,
  MAX_LIVE_SWAPS,
  recognizeLive,
  recordLiveSwap,
  suggestSideboard,
} from './client-deck-service';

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
  // Out: cards of the deck's main deck (EPHEMERATE); the memory fits the deck as it is now.
  const plan = { in: [{ name: 'Prismatic Strands', count: 2 }], out: [{ name: 'Mulldrifter', count: 2 }] };
  const other = { in: [{ name: 'Pyroblast', count: 2 }], out: [{ name: 'Augur of Bolas', count: 2 }] };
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
      sideboard: [
        { name: 'Hydroblast', count: 3 },
        { name: 'Pyroblast', count: 2 },
      ],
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
      at: '2026-12-02T10:00:00.000Z',
      in: [{ name: 'Prismatic Strands', count: 2, matches: 2 }],
      out: [{ name: 'Mulldrifter', count: 2, matches: 2 }],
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

  it('keeps the memory of one client deck across edits, fitted to its lists now (ADR-0030)', async () => {
    const ES = 'aaaaaaaa-0000-4000-8000-000000000001';
    const flicker = (deckId: number, over: Partial<Deck>): Deck => ({
      id: id(deckId),
      name: 'Flicker',
      format: 'pauper',
      mainboard: EPHEMERATE,
      sideboard: [{ name: 'Prismatic Strands', count: 3 }],
      createdAt: TS,
      updatedAt: TS,
      origin: 'synced',
      external: { source: 'endstep', id: ES },
      ...over,
    });
    // The client deck was rebuilt: its old local deck is superseded by id(21), which no longer plays
    // Mulldrifter. A guide written for the old local deck still applies.
    const rebuilt = EPHEMERATE.map((e) => (e.name === 'Mulldrifter' ? { name: 'Preordain', count: 4 } : e));
    const guide = {
      id: id(7),
      deckId: id(20),
      opponentArchetypeId: 'pauper-kuldotha-red',
      plan,
      notes: '',
      updatedAt: TS,
    };
    const find = vi.fn(async (deckId: string) => (deckId === id(20) ? guide : undefined));
    const deps = base({
      decks: repo([flicker(20, { supersededBy: id(21) }), flicker(21, { mainboard: rebuilt })]),
      guides: { find },
      matches: {
        list: vi.fn(async () => [match(1, { deckId: id(20), opponentArchetypeId: 'pauper-kuldotha-red' })]),
      },
    });
    const suggestion = await suggestSideboard(
      { deckId: id(21), opponentArchetypeId: 'pauper-kuldotha-red' },
      deps,
    );
    expect(find.mock.calls.map(([deckId]) => deckId)).toEqual([id(21), id(20)]);
    expect(suggestion.guide).toEqual(guide);
    expect(suggestion.learned).toEqual({
      matches: 1,
      at: '2026-12-01T10:00:00.000Z',
      in: [{ name: 'Prismatic Strands', count: 2, matches: 1 }],
      out: [], // Mulldrifter was edited out of the deck
    });
  });
});

describe('captureClientDeck with the deck selected on the client (ADR-0030)', () => {
  const ES = 'aaaaaaaa-0000-4000-8000-000000000001';
  const linked: Deck = {
    id: id(30),
    name: 'Flicker',
    format: 'pauper',
    mainboard: EPHEMERATE,
    sideboard: [],
    createdAt: TS,
    updatedAt: TS,
    origin: 'synced',
    external: { source: 'endstep', id: ES },
  };

  it('keeps an 8-card edit on the same deck, and saves a superseded deck with its successor', async () => {
    const edited = [
      ...EPHEMERATE.filter((e) => e.name !== 'Mulldrifter' && e.name !== 'Archaeomancer'),
      { name: 'Preordain', count: 4 },
      { name: 'Brainstorm', count: 4 },
    ];
    const decks = repo([{ ...linked }]);
    const same = await captureClientDeck(
      { format: 'pauper', mainboard: edited, sideboard: [], externalId: ES },
      deps(decks),
    );
    expect(same.result).toMatchObject({
      deckId: id(30),
      link: 'variant',
      badge: { kind: 'revision', added: 8, removed: 8 },
    });
    expect(same.supersededId).toBeUndefined();

    const rebuilt = Array.from({ length: 31 }, (_, i) => ({ name: `Card ${i}`, count: 2 }));
    const fresh = repo([{ ...linked }]);
    const next = await captureClientDeck(
      { format: 'pauper', mainboard: rebuilt, sideboard: [], externalId: ES },
      deps(fresh),
    );
    expect(next.supersededId).toBe(id(30));
    expect(next.savedId).toBe(next.result?.deckId);
    expect(fresh.save.mock.calls.map(([d]) => [d.id, d.supersededBy, d.external?.id])).toEqual([
      [id(30), next.result?.deckId, ES],
      [next.result?.deckId, undefined, ES],
    ]);
  });

  it('rejects a client deck id of the wrong shape', async () => {
    const decks = repo([{ ...linked }]);
    for (const externalId of ['not-an-id', 42, '']) {
      const { result } = await captureClientDeck(
        { format: 'pauper', mainboard: EPHEMERATE, sideboard: [], externalId },
        deps(decks),
      );
      expect(result).toBeNull();
    }
    expect(decks.save).not.toHaveBeenCalled();
  });
});

describe('listDeckMatchups (the dashboard Sideboard view, ADR-0036)', () => {
  const flicker: Deck = {
    id: id(1),
    name: 'Flicker',
    format: 'pauper',
    mainboard: EPHEMERATE,
    sideboard: [{ name: 'Prismatic Strands', count: 3 }],
    createdAt: TS,
    updatedAt: TS,
  };
  const swaps = { in: [{ name: 'Prismatic Strands', count: 2 }], out: [{ name: 'Mulldrifter', count: 2 }] };
  const match = (i: number, over: Partial<Match> = {}): Match => ({
    id: id(300 + i),
    startedAt: `2026-12-0${i}T10:00:00.000Z`,
    format: 'pauper',
    deckId: id(1),
    games: [
      {
        number: 1,
        onThePlay: true,
        // Kuldotha Red's public cards: the classifier names it when the player did not.
        opponentCardsSeen: ['Goblin Bushwhacker', 'Fireblast', 'Chain Lightning'],
      },
      { number: 2, onThePlay: false, opponentCardsSeen: [], sideboardPlan: swaps },
    ],
    ...over,
  });
  const guide = (archetype: string, n: number): SideboardGuide => ({
    id: id(400 + n),
    deckId: id(1),
    opponentArchetypeId: archetype,
    plan: { in: [], out: [] },
    notes: '',
    updatedAt: TS,
  });
  const deps = (matches: Match[], guides: SideboardGuide[] = []) => ({
    decks: repo([flicker]),
    guides: { listForDeck: vi.fn(async (deckId: string) => guides.filter((g) => g.deckId === deckId)) },
    matches: { list: vi.fn(async () => matches) },
    classifier,
    formatOf: (archetypeId: string) => archetypeFormat(seedCatalogue, archetypeId),
  });

  it('auto-surfaces the latest recorded swaps per matchup, archetypes estimated when not set', async () => {
    const result = await listDeckMatchups(
      id(1),
      deps([match(1), match(2, { opponentArchetypeId: 'pauper-affinity', games: [] })]),
    );
    expect(result.faced).toEqual(['pauper-affinity', 'pauper-kuldotha-red']);
    expect(result.plans).toEqual([
      {
        archetypeId: 'pauper-kuldotha-red',
        guide: null,
        learned: {
          matches: 1,
          at: '2026-12-01T10:00:00.000Z',
          in: [{ name: 'Prismatic Strands', count: 2, matches: 1 }],
          out: [{ name: 'Mulldrifter', count: 2, matches: 1 }],
        },
      },
    ]);
  });

  it('leaves out guides and matches of another format (no cross-format pollution)', async () => {
    const result = await listDeckMatchups(
      id(1),
      deps(
        [match(1, { format: 'standard', opponentArchetypeId: 'standard-izzet-prowess' })],
        [guide('standard-izzet-prowess', 1), guide('pauper-affinity', 2)],
      ),
    );
    expect(result.faced).toEqual([]);
    expect(result.plans.map((p) => p.archetypeId)).toEqual(['pauper-affinity']);
  });

  it('never counts a practice match against a bot in the matchups (ADR-0060)', async () => {
    const result = await listDeckMatchups(
      id(1),
      deps([match(1, { vsBot: true }), match(2, { opponentArchetypeId: 'pauper-affinity', games: [] })]),
    );
    expect(result.faced).toEqual(['pauper-affinity']);
    expect(result.plans).toEqual([]);
  });

  it('answers nothing for an invalid or unknown deck id', async () => {
    for (const raw of [42, '', 'x'.repeat(65), id(99)])
      expect(await listDeckMatchups(raw, deps([match(1)]))).toEqual({ faced: [], plans: [] });
  });
});

describe('live sideboarding (match in progress, ADR-0037)', () => {
  const memory = (initial: unknown = null) => {
    let value = initial;
    const storage: LiveSwapStorage & { value: () => unknown } = {
      getValue: vi.fn(async () => value),
      setValue: vi.fn(async (next) => {
        value = next;
      }),
      value: () => value,
    };
    return storage;
  };
  const flicker: Deck = {
    id: id(1),
    name: 'Flicker',
    format: 'pauper',
    mainboard: EPHEMERATE,
    sideboard: [{ name: 'Prismatic Strands', count: 3 }],
    createdAt: TS,
    updatedAt: TS,
  };
  const swap = (over: Record<string, unknown> = {}) => ({
    matchId: id(700),
    deckId: id(1),
    format: 'pauper',
    opponentArchetypeId: 'pauper-kuldotha-red',
    game: 2,
    in: [{ name: 'Prismatic Strands', count: 3 }],
    out: [{ name: 'Mulldrifter', count: 3 }],
    ...over,
  });
  const now = () => new Date('2026-12-16T12:00:00.000Z');
  const deps = (matches: Match[], live: LiveSwapStorage) => ({
    decks: repo([flicker]),
    guides: { listForDeck: vi.fn(async () => []) },
    matches: { list: vi.fn(async () => matches) },
    classifier,
    formatOf: (archetypeId: string) => archetypeFormat(seedCatalogue, archetypeId),
    live,
  });

  it('shows a confirmed sideboarding in the matchup plans at once, before the match is saved', async () => {
    const live = memory();
    expect(await recordLiveSwap(swap(), { storage: live, now })).toBe(true);
    const result = await listDeckMatchups(id(1), deps([], live));
    expect(result.faced).toEqual(['pauper-kuldotha-red']);
    expect(result.plans).toEqual([
      {
        archetypeId: 'pauper-kuldotha-red',
        guide: null,
        learned: {
          matches: 1,
          at: '2026-12-16T12:00:00.000Z', // the choice itself (match in progress)
          in: [{ name: 'Prismatic Strands', count: 3, matches: 1 }],
          out: [{ name: 'Mulldrifter', count: 3, matches: 1 }],
        },
      },
    ]);
  });

  it('is replaced by the saved match: never counted twice, then forgotten', async () => {
    const live = memory();
    await recordLiveSwap(swap(), { storage: live, now });
    const saved: Match = {
      id: id(700),
      startedAt: '2026-12-16T11:00:00.000Z',
      format: 'pauper',
      deckId: id(1),
      opponentArchetypeId: 'pauper-kuldotha-red',
      result: 'win',
      games: [
        { number: 1, onThePlay: true, opponentCardsSeen: [] },
        {
          number: 2,
          onThePlay: false,
          opponentCardsSeen: [],
          sideboardPlan: {
            in: [{ name: 'Prismatic Strands', count: 2 }],
            out: [{ name: 'Mulldrifter', count: 2 }],
          },
        },
      ],
    };
    const result = await listDeckMatchups(id(1), deps([saved], live));
    expect(result.plans[0]?.learned).toMatchObject({ matches: 1, in: [{ count: 2 }] });
    await forgetLiveSwap(id(700), live);
    expect(live.value()).toEqual([]);
    await forgetLiveSwap(id(701), live); // nothing to forget: nothing written
    expect(live.setValue).toHaveBeenCalledTimes(2);
  });

  it('keeps the latest choice per match, a bounded number of matches', async () => {
    const live = memory();
    await recordLiveSwap(swap(), { storage: live, now });
    await recordLiveSwap(swap({ game: 3, in: [{ name: 'Prismatic Strands', count: 1 }] }), {
      storage: live,
      now,
    });
    expect(live.value()).toEqual([expect.objectContaining({ game: 3, at: '2026-12-16T12:00:00.000Z' })]);
    for (let i = 0; i < MAX_LIVE_SWAPS + 3; i++)
      await recordLiveSwap(swap({ matchId: id(710 + i) }), { storage: live, now });
    expect(live.value()).toHaveLength(MAX_LIVE_SWAPS);
  });

  it('ignores a kept deck, an unknown format, invalid input, and unreadable storage', async () => {
    const live = memory('corrupt');
    for (const raw of [
      swap({ in: [], out: [] }),
      swap({ format: 'other' }),
      swap({ matchId: 'not-a-uuid' }),
      swap({ game: 1 }),
      swap({ extra: true }),
      null,
    ])
      expect(await recordLiveSwap(raw, { storage: live, now })).toBe(false);
    expect(live.setValue).not.toHaveBeenCalled();
    // A corrupt stored value reads as "nothing live": plans still load.
    expect(await listDeckMatchups(id(1), deps([], live))).toEqual({ faced: [], plans: [] });
  });
});
