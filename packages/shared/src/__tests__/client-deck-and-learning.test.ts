import { describe, expect, it } from 'vitest';
import { reconcileClientDeck } from '../domain/client-deck.ts';
import { cardsFingerprint, deckFingerprint } from '../domain/deck-fingerprint.ts';
import { sameDeckIds } from '../domain/deck-identity.ts';
import { learnSideboardPlan } from '../domain/sideboard-learning.ts';
import type { Deck } from '../schemas/deck.ts';
import { type Match, MatchSchema, type SideboardPlan } from '../schemas/match.ts';

const at = '2026-12-15T12:00:00.000Z';
let n = 0;
const deps = () => ({
  now: () => new Date(at),
  newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
});
const deck = (over: Partial<Deck> & Pick<Deck, 'id' | 'mainboard'>): Deck => ({
  name: 'Flicker',
  format: 'pauper',
  sideboard: [],
  createdAt: at,
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...over,
});
const ID = (i: number) => `00000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`;
const BASE = [
  { name: 'Ephemerate', count: 4 },
  { name: 'Mulldrifter', count: 4 },
  { name: 'Augur of Bolas', count: 4 },
  { name: 'Island', count: 48 },
];

describe('reconcileClientDeck (the deck the client registered for the match)', () => {
  it('is the saved deck when the list is the same, and fills its missing sideboard', () => {
    const saved = deck({ id: ID(1), mainboard: BASE, origin: 'imported' });
    const r = reconcileClientDeck(
      [saved],
      { format: 'pauper', mainboard: BASE, sideboard: [{ name: 'Pyroblast', count: 2 }] },
      deps(),
    );
    expect(r).toMatchObject({ link: 'exact', badge: { kind: 'exact' }, save: true });
    expect(r.deck.sideboard).toEqual([{ name: 'Pyroblast', count: 2 }]);
    expect(
      reconcileClientDeck([saved], { format: 'pauper', mainboard: BASE, sideboard: [] }, deps()).save,
    ).toBe(false);
  });

  it('records a +X / −Y revision for a close list, and reuses it next time', () => {
    const saved = deck({ id: ID(2), mainboard: BASE, origin: 'synced' });
    const next = [
      ...BASE.slice(0, 3),
      { name: 'Island', count: 46 },
      { name: 'Prismatic Strands', count: 2 },
    ];
    const r = reconcileClientDeck([saved], { format: 'pauper', mainboard: next, sideboard: [] }, deps());
    expect(r.badge).toEqual({ kind: 'revision', added: 2, removed: 2 });
    expect(r.link).toBe('variant');
    expect(r.deck.currentRevisionId).toBe(r.revisionId);
    const again = reconcileClientDeck([r.deck], { format: 'pauper', mainboard: next, sideboard: [] }, deps());
    expect(again).toMatchObject({ save: false, revisionId: r.revisionId, badge: { kind: 'revision' } });
    // Back to the base list: no new revision, the base is current again.
    const back = reconcileClientDeck([r.deck], { format: 'pauper', mainboard: BASE, sideboard: [] }, deps());
    expect(back).toMatchObject({ save: true, badge: { kind: 'synced' } });
    expect(back.deck.currentRevisionId).toBeUndefined();
    // An older revision again.
    const other = reconcileClientDeck(
      [back.deck],
      { format: 'pauper', mainboard: next, sideboard: [] },
      deps(),
    );
    expect(other).toMatchObject({ link: 'variant', revisionId: r.revisionId });
  });

  it('completes a detected (partial) deck the list contains', () => {
    const partial = deck({
      id: ID(3),
      mainboard: [{ name: 'Ephemerate', count: 2 }],
      origin: 'detected',
      format: 'other',
    });
    const r = reconcileClientDeck([partial], { format: 'pauper', mainboard: BASE, sideboard: [] }, deps());
    expect(r).toMatchObject({ link: 'exact', badge: { kind: 'synced' }, save: true });
    expect(r.deck).toMatchObject({ id: ID(3), origin: 'synced', format: 'pauper', mainboard: BASE });
  });

  it('creates a new synced deck for a list far from every saved deck, or in another format', () => {
    const modern = deck({ id: ID(4), mainboard: BASE, format: 'modern' });
    const far = deck({ id: ID(5), mainboard: [{ name: 'Lightning Bolt', count: 60 }] });
    const r = reconcileClientDeck(
      [modern, far],
      { format: 'pauper', mainboard: BASE, sideboard: [] },
      { ...deps(), name: 'Azorius Ephemerate' },
    );
    expect(r).toMatchObject({ link: 'detected', badge: { kind: 'synced' }, save: true });
    expect(r.deck).toMatchObject({ name: 'Azorius Ephemerate', origin: 'synced', format: 'pauper' });
    const unnamed = reconcileClientDeck([], { format: 'pauper', mainboard: BASE, sideboard: [] }, deps());
    expect(unnamed.deck.name).toBe('Augur of Bolas / Ephemerate');
  });

  it('tells two tunings of one main deck apart by their sideboard, whatever their names', () => {
    const older = deck({
      id: ID(7),
      name: 'Flicker vs aggro',
      mainboard: BASE,
      sideboard: [{ name: 'Pyroblast', count: 3 }],
    });
    const newer = deck({
      id: ID(8),
      name: 'Flicker vs control',
      mainboard: BASE,
      sideboard: [{ name: 'Hydroblast', count: 3 }],
      updatedAt: '2026-12-10T00:00:00.000Z',
    });
    const played = (sideboard: Deck['sideboard']) =>
      reconcileClientDeck([older, newer], { format: 'pauper', mainboard: BASE, sideboard }, deps()).deck.id;
    expect(played([{ name: 'pyroblast', count: 3 }])).toBe(ID(7));
    expect(played([{ name: 'Hydroblast', count: 3 }])).toBe(ID(8));
    expect(played([])).toBe(ID(8)); // no sideboard to tell: the most recent
  });

  it('starts a new deck when the change is too large for a revision', () => {
    const saved = deck({ id: ID(6), mainboard: BASE });
    const changed = [
      { name: 'Ephemerate', count: 4 },
      { name: 'Island', count: 40 },
      { name: 'Counterspell', count: 16 },
    ];
    expect(
      reconcileClientDeck([saved], { format: 'pauper', mainboard: changed, sideboard: [] }, deps()).link,
    ).toBe('detected');
  });
});

const match = (i: number, over: Partial<Match>): Match =>
  MatchSchema.parse({
    id: ID(10 + i),
    startedAt: `2026-12-${String(i).padStart(2, '0')}T10:00:00.000Z`,
    format: 'pauper',
    deckId: ID(1),
    opponentArchetypeId: 'pauper-kuldotha-red',
    games: [
      { number: 1, onThePlay: true, opponentCardsSeen: [] },
      {
        number: 2,
        onThePlay: false,
        opponentCardsSeen: [],
        sideboardPlan: {
          in: [{ name: 'Prismatic Strands', count: 2 }],
          out: [{ name: 'Preordain', count: 2 }],
        },
      },
    ],
    ...over,
  });

const games = (...plans: Array<SideboardPlan | null>) => [
  { number: 1, onThePlay: true, opponentCardsSeen: [] },
  ...plans.map((plan, i) => ({
    number: i + 2,
    onThePlay: i % 2 === 0,
    opponentCardsSeen: [],
    ...(plan ? { sideboardPlan: plan } : {}),
  })),
];
const STRANDS = { in: [{ name: 'Prismatic Strands', count: 3 }], out: [{ name: 'Preordain', count: 3 }] };
const PYRO = { in: [{ name: 'Pyroblast', count: 2 }], out: [{ name: 'Ponder', count: 2 }] };

describe('learnSideboardPlan (the player’s sideboard memory for one matchup)', () => {
  const scope = {
    deckIds: new Set([ID(1)]),
    format: 'pauper' as const,
    archetypeId: 'pauper-kuldotha-red',
    archetypeOf: (m: Match) => m.opponentArchetypeId,
  };

  it('is the latest real choice: the last changed game of the most recent match in the matchup', () => {
    const plan = learnSideboardPlan(
      [
        match(1, { games: games(STRANDS) }),
        match(2, {
          games: games(STRANDS, {
            in: [...STRANDS.in, { name: 'Weather the Storm', count: 1 }],
            out: [...STRANDS.out, { name: 'Island', count: 1 }],
          }),
        }),
        match(3, { games: games({ in: [], out: [] }) }), // kept the deck: no choice, skipped
      ],
      scope,
    );
    expect(plan).toEqual({
      matches: 2,
      at: '2026-12-02T10:00:00.000Z',
      in: [
        { name: 'Prismatic Strands', count: 3, matches: 2 },
        { name: 'Weather the Storm', count: 1, matches: 1 },
      ],
      out: [
        { name: 'Preordain', count: 3, matches: 2 },
        { name: 'Island', count: 1, matches: 1 },
      ],
    });
  });

  it('updates as soon as the player makes a new choice in the matchup', () => {
    const before = [match(1, { games: games(STRANDS) }), match(2, { games: games(STRANDS) })];
    expect(learnSideboardPlan(before, scope)?.in[0]?.name).toBe('Prismatic Strands');
    const after = learnSideboardPlan([...before, match(3, { games: games(PYRO) })], scope);
    expect(after).toEqual({
      matches: 3,
      at: '2026-12-03T10:00:00.000Z',
      in: [{ name: 'Pyroblast', count: 2, matches: 1 }],
      out: [{ name: 'Ponder', count: 2, matches: 1 }],
    });
  });

  it('isolates the matchup: another deck, format or opponent archetype never leaks in', () => {
    const mine = match(1, { games: games(STRANDS) });
    const others = [
      match(5, { deckId: ID(9), games: games(PYRO) }), // another deck (same archetype or not)
      match(6, { format: 'modern', games: games(PYRO) }), // another format
      match(7, { format: 'other', games: games(PYRO) }), // unknown format: never matches
      match(8, { opponentArchetypeId: 'pauper-affinity', games: games(PYRO) }), // another matchup
      match(9, { games: games(null) }), // sided game without a recorded plan
      (({ deckId: _, ...m }) => ({ ...m, startedAt: '2026-12-30T10:00:00.000Z' }))(
        match(4, { games: games(PYRO) }),
      ),
    ];
    expect(learnSideboardPlan([mine, ...others], scope)).toEqual({
      matches: 1,
      at: '2026-12-01T10:00:00.000Z',
      in: [{ name: 'Prismatic Strands', count: 3, matches: 1 }],
      out: [{ name: 'Preordain', count: 3, matches: 1 }],
    });
    expect(learnSideboardPlan([mine], { ...scope, format: 'modern' })).toBeNull();
    expect(learnSideboardPlan([mine], { ...scope, format: 'other' })).toBeNull();
    expect(learnSideboardPlan([mine], { ...scope, deckIds: new Set([ID(9)]) })).toBeNull();
    expect(learnSideboardPlan([mine], { ...scope, archetypeId: 'pauper-affinity' })).toBeNull();
  });

  it('files a match under the archetype the player set, else its estimate', () => {
    const { opponentArchetypeId: _, ...unconfirmed } = match(1, { games: games(STRANDS) });
    const corrected = match(2, { opponentArchetypeId: 'pauper-affinity', games: games(PYRO) });
    const estimate = () => 'pauper-kuldotha-red';
    const archetypeOf = (m: Match) => m.opponentArchetypeId ?? estimate();
    expect(learnSideboardPlan([unconfirmed, corrected], { ...scope, archetypeOf })?.in[0]?.name).toBe(
      'Prismatic Strands',
    );
    expect(
      learnSideboardPlan([unconfirmed, corrected], { ...scope, archetypeOf, archetypeId: 'pauper-affinity' })
        ?.in[0]?.name,
    ).toBe('Pyroblast');
    expect(learnSideboardPlan([unconfirmed], scope)).toBeNull(); // no archetype at all: not filed
    expect(learnSideboardPlan([], scope)).toBeNull();
  });

  it('counts a swap once per match however the client spelt the card', () => {
    const spelt = { in: [{ name: 'prismatic strands', count: 3 }], out: [{ name: 'PREORDAIN', count: 3 }] };
    const plan = learnSideboardPlan(
      [match(1, { games: games(spelt) }), match(2, { games: games(STRANDS, STRANDS) })],
      scope,
    );
    expect(plan?.in).toEqual([{ name: 'Prismatic Strands', count: 3, matches: 2 }]);
  });
});

describe('deck fingerprint (the identity of a deck the client never named)', () => {
  const side = [{ name: 'Pyroblast', count: 2 }];

  it('ignores names, order, spelling and split entries; tells format, copies and sideboard apart', () => {
    const a = { format: 'pauper' as const, mainboard: BASE, sideboard: side };
    const shuffled = {
      format: 'pauper' as const,
      mainboard: [
        { name: 'Island', count: 40 },
        { name: 'ephemerate', count: 4 },
        { name: 'Mulldrifter', count: 4 },
        { name: 'Augur of Bolas', count: 4 },
        { name: 'Island', count: 8 },
      ],
      sideboard: [{ name: 'PYROBLAST', count: 2 }],
    };
    expect(deckFingerprint(shuffled)).toBe(deckFingerprint(a));
    expect(deckFingerprint({ ...a, format: 'modern' })).not.toBe(deckFingerprint(a));
    expect(deckFingerprint({ ...a, sideboard: [] })).not.toBe(deckFingerprint(a));
    expect(deckFingerprint({ ...a, mainboard: [...BASE, { name: 'Ponder', count: 1 }] })).not.toBe(
      deckFingerprint(a),
    );
    expect(
      cardsFingerprint([
        { name: 'Ponder', count: 0 },
        { name: ' ', count: 1 },
      ]),
    ).toBe(cardsFingerprint([]));
  });

  it('groups a deck with its renamed or duplicated copies, never with other decks of its archetype', () => {
    const decks = [
      deck({ id: ID(1), name: 'Flicker', archetypeId: 'pauper-flicker', mainboard: BASE, sideboard: side }),
      deck({
        id: ID(2),
        name: 'Flicker (copy)',
        archetypeId: 'pauper-flicker',
        mainboard: BASE,
        sideboard: side,
      }),
      deck({ id: ID(3), name: 'Flicker v2', archetypeId: 'pauper-flicker', mainboard: BASE, sideboard: [] }),
      deck({ id: ID(4), name: 'Flicker', format: 'modern', mainboard: BASE, sideboard: side }),
    ];
    expect([...sameDeckIds(decks, ID(1))].sort()).toEqual([ID(1), ID(2)]);
    expect([...sameDeckIds(decks, ID(3))]).toEqual([ID(3)]);
    expect([...sameDeckIds(decks, ID(42))]).toEqual([ID(42)]);
  });
});
