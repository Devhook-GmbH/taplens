import { describe, expect, it } from 'vitest';
import { reconcileClientDeck } from '../domain/client-deck.ts';
import { learnSideboardPlan } from '../domain/sideboard-learning.ts';
import type { Deck } from '../schemas/deck.ts';
import { type Match, MatchSchema } from '../schemas/match.ts';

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

describe('learnSideboardPlan (the player’s own past swaps in the matchup)', () => {
  const scope = {
    deckIds: new Set([ID(1)]),
    archetypeId: 'pauper-kuldotha-red',
    archetypeOf: (m: Match) => m.opponentArchetypeId,
  };

  it('recommends the swaps made in at least half of the recent matches', () => {
    const plan = learnSideboardPlan(
      [
        match(1, {}),
        match(2, {
          games: [
            { number: 1, onThePlay: true, opponentCardsSeen: [] },
            {
              number: 2,
              onThePlay: true,
              opponentCardsSeen: [],
              sideboardPlan: {
                in: [{ name: 'Prismatic Strands', count: 3 }],
                out: [{ name: 'Preordain', count: 3 }],
              },
            },
            {
              number: 3,
              onThePlay: true,
              opponentCardsSeen: [],
              sideboardPlan: {
                in: [
                  { name: 'Prismatic Strands', count: 3 },
                  { name: 'Weather the Storm', count: 1 },
                ],
                out: [
                  { name: 'Preordain', count: 3 },
                  { name: 'Island', count: 1 },
                ],
              },
            },
          ],
        }),
        match(3, {}),
        match(4, { opponentArchetypeId: 'pauper-affinity' }), // another matchup
        match(5, { deckId: ID(9) }), // another deck
        match(6, { games: [{ number: 1, onThePlay: true, opponentCardsSeen: [] }] }), // Bo1, nothing learnt
      ],
      scope,
    );
    expect(plan).toEqual({
      matches: 3,
      in: [{ name: 'Prismatic Strands', count: 2, matches: 3 }],
      out: [{ name: 'Preordain', count: 2, matches: 3 }],
    });
  });

  it('keeps only the most recent matches, and uses estimates for unconfirmed ones', () => {
    const list = [1, 2, 3].map((i) => {
      const { opponentArchetypeId: _, ...m } = match(i, {});
      return m;
    });
    expect(
      learnSideboardPlan(list, { ...scope, archetypeOf: () => 'pauper-kuldotha-red', limit: 1 })?.matches,
    ).toBe(1);
    expect(learnSideboardPlan(list, scope)).toBeNull();
    expect(learnSideboardPlan([], scope)).toBeNull();
  });
});
