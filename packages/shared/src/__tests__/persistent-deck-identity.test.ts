import { describe, expect, it } from 'vitest';
import { reconcileClientDeck } from '../domain/client-deck.ts';
import { deckIdentity, sameDeckIds } from '../domain/deck-identity.ts';
import { currentList } from '../domain/deck-lists.ts';
import { learnSideboardPlan } from '../domain/sideboard-learning.ts';
import type { CardEntry } from '../schemas/card.ts';
import { type Deck, DeckSchema, MAX_DECK_REVISIONS } from '../schemas/deck.ts';
import { type Match, MatchSchema } from '../schemas/match.ts';

/**
 * ADR-0030 (persistent deck identity): the player's deck on the game client is a persistent object.
 * Editing it, even swapping 8+ cards, keeps its sideboard memory; only another client deck starts a
 * separate history; the plan shown fits the deck as it is now.
 */

const at = '2026-12-16T12:00:00.000Z';
const ID = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
const ES = (i: number) => `aaaaaaaa-0000-4000-8000-${String(i).padStart(12, '0')}`;
const deps = () => {
  let n = 500;
  return { now: () => new Date(at), newId: () => ID(++n) };
};
const four = (...names: string[]): CardEntry[] => names.map((name) => ({ name, count: 4 }));

const MAIN = four(
  'Ephemerate',
  'Mulldrifter',
  'Augur of Bolas',
  'Preordain',
  'Ponder',
  'Counterspell',
  'Arcane Signet',
  'Mnemonic Wall',
  'Ghostly Flicker',
  'Stonehorn Dignitary',
  'Dinrova Horror',
  'Kor Skyfisher',
  'Prismatic Strands',
  'Island',
  'Plains',
);
const SIDE = [
  { name: 'Hydroblast', count: 3 },
  { name: 'Prismatic Strands', count: 2 },
  { name: 'Weather the Storm', count: 4 },
];
/** The same client deck after 8 swaps: 16 copies changed (more than a close list by cards alone). */
const EDITED = [
  ...MAIN.filter((e) => e.name !== 'Preordain' && e.name !== 'Arcane Signet'),
  ...four('Brainstorm', 'Thraben Charm'),
];

const deck = (over: Partial<Deck> & Pick<Deck, 'id'>): Deck =>
  DeckSchema.parse({
    name: 'Flicker Tron',
    format: 'pauper',
    mainboard: MAIN,
    sideboard: SIDE,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    origin: 'synced',
    ...over,
  });
const linked = (id: number, es: number, over: Partial<Deck> = {}) =>
  deck({ id: ID(id), external: { source: 'endstep', id: ES(es) }, ...over });

describe('deck identity (the client deck, not its cards)', () => {
  it('keeps every local deck of one client deck together, whatever its cards', () => {
    const decks = [
      linked(1, 1),
      linked(2, 1, { mainboard: EDITED, supersededBy: ID(3) }),
      linked(3, 1, { mainboard: four('Counterspell', 'Island') }),
      linked(4, 2), // another client deck with the very same cards
      deck({ id: ID(5) }), // an imported copy with the same cards, never named by the client
    ];
    expect([...sameDeckIds(decks, ID(1))].sort()).toEqual([ID(1), ID(2), ID(3)]);
    expect([...sameDeckIds(decks, ID(3))].sort()).toEqual([ID(1), ID(2), ID(3)]);
    expect([...sameDeckIds(decks, ID(4))]).toEqual([ID(4)]);
    expect([...sameDeckIds(decks, ID(5))]).toEqual([ID(5)]);
    expect(deckIdentity(decks[0] as Deck)).toBe(`endstep:${ES(1)}`);
    expect(deckIdentity(decks[4] as Deck)).toMatch(/^cards:/);
  });
});

describe('reconcileClientDeck with the client deck selected to play', () => {
  it('keeps an 8-card edit on the same deck as a revision (by cards alone it would be a new deck)', () => {
    const saved = linked(1, 1);
    const input = { format: 'pauper' as const, mainboard: EDITED, sideboard: SIDE };
    const byCards = reconcileClientDeck([saved], input, deps());
    expect(byCards.link).toBe('detected');
    expect(byCards.deck.id).not.toBe(ID(1));

    const known = reconcileClientDeck([saved], { ...input, externalId: ES(1) }, deps());
    expect(known).toMatchObject({
      save: true,
      link: 'variant',
      badge: { kind: 'revision', added: 8, removed: 8 },
    });
    expect(known.deck.id).toBe(ID(1));
    expect(known.superseded).toBeUndefined();
    expect(currentList(known.deck)).toEqual(expect.arrayContaining(four('Brainstorm', 'Thraben Charm')));
    expect(DeckSchema.safeParse(known.deck).success).toBe(true);

    // The same list again: the same revision, nothing to save.
    const again = reconcileClientDeck([known.deck], { ...input, externalId: ES(1) }, deps());
    expect(again).toMatchObject({ save: false, link: 'exact', revisionId: known.revisionId });
  });

  it('goes back to the base list or a known revision without a duplicate', () => {
    const first = reconcileClientDeck(
      [linked(1, 1)],
      { format: 'pauper', mainboard: EDITED, sideboard: SIDE, externalId: ES(1) },
      deps(),
    ).deck;
    const back = reconcileClientDeck(
      [first],
      { format: 'pauper', mainboard: MAIN, sideboard: SIDE, externalId: ES(1) },
      deps(),
    );
    expect(back).toMatchObject({ link: 'exact', badge: { kind: 'synced' } });
    expect(back.deck.currentRevisionId).toBeUndefined();
    const forth = reconcileClientDeck(
      [back.deck],
      { format: 'pauper', mainboard: EDITED, sideboard: SIDE, externalId: ES(1) },
      deps(),
    );
    expect(forth).toMatchObject({ link: 'variant', revisionId: first.currentRevisionId });
    expect(forth.deck.revisions).toHaveLength(1);
  });

  it('continues a change too large for a revision in a new deck that supersedes the old one', () => {
    const rebuilt = Array.from({ length: 31 }, (_, i) => ({ name: `New Card ${i}`, count: 2 }));
    const saved = linked(1, 1, { folder: 'Pauper', archetypeId: 'pauper-flicker-tron' });
    const result = reconcileClientDeck(
      [saved],
      { format: 'other', mainboard: rebuilt, sideboard: [], externalId: ES(1) },
      deps(),
    );
    expect(result.link).toBe('detected');
    expect(result.deck).toMatchObject({
      name: 'Flicker Tron',
      format: 'pauper',
      folder: 'Pauper',
      archetypeId: 'pauper-flicker-tron',
      external: { source: 'endstep', id: ES(1) },
    });
    expect(result.superseded).toMatchObject({ id: ID(1), supersededBy: result.deck.id, updatedAt: at });
    const after = [result.superseded as Deck, result.deck];
    expect(sameDeckIds(after, result.deck.id)).toEqual(new Set([result.deck.id, ID(1)]));

    // No revision slot left: the same.
    const full = linked(2, 2, {
      revisions: Array.from({ length: MAX_DECK_REVISIONS }, (_, i) => ({
        id: ID(100 + i),
        added: [{ name: `Card ${i}`, count: 1 }],
        removed: [],
        createdAt: at,
      })),
    });
    const fullResult = reconcileClientDeck(
      [full],
      { format: 'pauper', mainboard: EDITED, sideboard: SIDE, externalId: ES(2) },
      deps(),
    );
    expect(fullResult.superseded?.supersededBy).toBe(fullResult.deck.id);
  });

  it('never plays a list on another client deck, even one with the same cards', () => {
    const other = linked(1, 2);
    const result = reconcileClientDeck(
      [other],
      { format: 'pauper', mainboard: MAIN, sideboard: SIDE, externalId: ES(1) },
      deps(),
    );
    expect(result.deck.id).not.toBe(ID(1));
    expect(result.deck.external).toEqual({ source: 'endstep', id: ES(1) });
    expect(result).toMatchObject({ save: true, link: 'detected' });
  });

  it('links a deck found by its list when the client deck has no local deck yet', () => {
    const imported = deck({ id: ID(1), origin: 'imported' });
    const result = reconcileClientDeck(
      [imported],
      { format: 'pauper', mainboard: MAIN, sideboard: SIDE, externalId: ES(1) },
      deps(),
    );
    expect(result).toMatchObject({ save: true, link: 'exact', deck: { id: ID(1), updatedAt: at } });
    expect(result.deck.external).toEqual({ source: 'endstep', id: ES(1) });
    // A deck read for the first time: linked too.
    const fresh = reconcileClientDeck(
      [],
      { format: 'pauper', mainboard: MAIN, sideboard: SIDE, externalId: ES(1) },
      deps(),
    );
    expect(fresh.deck.external).toEqual({ source: 'endstep', id: ES(1) });
  });

  it('follows the client deck’s sideboard; a deck the client never named keeps its own', () => {
    const newSide = [{ name: 'Pyroblast', count: 4 }];
    const known = reconcileClientDeck(
      [linked(1, 1)],
      { format: 'pauper', mainboard: MAIN, sideboard: newSide, externalId: ES(1) },
      deps(),
    );
    expect(known).toMatchObject({ save: true, link: 'exact', deck: { sideboard: newSide } });
    const kept = reconcileClientDeck(
      [linked(1, 1)],
      { format: 'pauper', mainboard: MAIN, sideboard: [], externalId: ES(1) },
      deps(),
    );
    expect(kept).toMatchObject({ save: false, deck: { sideboard: SIDE } });
    const unnamed = reconcileClientDeck(
      [deck({ id: ID(2) })],
      { format: 'pauper', mainboard: MAIN, sideboard: newSide },
      deps(),
    );
    expect(unnamed.deck.sideboard).toEqual(SIDE);
  });

  it('never picks a superseded deck by its list alone', () => {
    const old = linked(1, 1, { supersededBy: ID(2) });
    const result = reconcileClientDeck([old], { format: 'pauper', mainboard: MAIN, sideboard: SIDE }, deps());
    expect(result.deck.id).not.toBe(ID(1));
  });
});

const PLAN = {
  in: [
    { name: 'Hydroblast', count: 3 },
    { name: 'Prismatic Strands', count: 2 },
  ],
  out: [
    { name: 'Preordain', count: 4 },
    { name: 'Arcane Signet', count: 1 },
  ],
};
const match = (i: number, deckId: string, plan = PLAN): Match =>
  MatchSchema.parse({
    id: ID(200 + i),
    startedAt: `2026-12-${String(i).padStart(2, '0')}T10:00:00.000Z`,
    format: 'pauper',
    deckId,
    opponentArchetypeId: 'pauper-kuldotha-red',
    games: [
      { number: 1, onThePlay: true, opponentCardsSeen: [] },
      { number: 2, onThePlay: false, opponentCardsSeen: [], sideboardPlan: plan },
    ],
  });
const scope = {
  format: 'pauper' as const,
  archetypeId: 'pauper-kuldotha-red',
  archetypeOf: (m: Match) => m.opponentArchetypeId,
};

describe('sideboard memory across edits of one client deck', () => {
  it('survives an edit, a re-base and a superseded deck; never leaks from another client deck', () => {
    const decks = [linked(1, 1, { supersededBy: ID(2) }), linked(2, 1, { mainboard: EDITED }), linked(3, 2)];
    const matches = [match(1, ID(1)), match(2, ID(3), { in: [{ name: 'Hydroblast', count: 1 }], out: [] })];
    const plan = learnSideboardPlan(matches, { ...scope, deckIds: sameDeckIds(decks, ID(2)) });
    expect(plan?.matches).toBe(1);
    expect(plan?.in.map((s) => s.name)).toEqual(['Hydroblast', 'Prismatic Strands']);
    expect(
      learnSideboardPlan([match(1, ID(1))], { ...scope, deckIds: sameDeckIds(decks, ID(3)) }),
    ).toBeNull();
  });

  it('fits the plan to the deck now: cards edited out are dropped, copies capped', () => {
    const now = {
      mainboard: EDITED, // Preordain and Arcane Signet edited out
      sideboard: [
        { name: 'Hydroblast', count: 2 }, // one copy cut
        { name: 'Weather the Storm', count: 4 }, // Prismatic Strands moved out of the sideboard
      ],
    };
    const plan = learnSideboardPlan([match(1, ID(1))], { ...scope, deckIds: new Set([ID(1)]), deck: now });
    expect(plan).toEqual({
      matches: 1,
      at: '2026-12-01T10:00:00.000Z',
      in: [{ name: 'Hydroblast', count: 2, matches: 1 }],
      out: [],
    });

    const allGone = { mainboard: EDITED, sideboard: [{ name: 'Weather the Storm', count: 4 }] };
    expect(
      learnSideboardPlan([match(1, ID(1))], { ...scope, deckIds: new Set([ID(1)]), deck: allGone }),
    ).toBeNull();
  });

  it('matches split cards by any face and leaves an unknown list unfiltered', () => {
    const split = { in: [{ name: 'Fire', count: 2 }], out: [{ name: 'Ponder', count: 2 }] };
    const now = { mainboard: MAIN, sideboard: [{ name: 'Fire // Ice', count: 2 }] };
    expect(
      learnSideboardPlan([match(1, ID(1), split)], { ...scope, deckIds: new Set([ID(1)]), deck: now })?.in,
    ).toEqual([{ name: 'Fire', count: 2, matches: 1 }]);
    const unknown = { mainboard: [], sideboard: [] };
    expect(
      learnSideboardPlan([match(1, ID(1))], { ...scope, deckIds: new Set([ID(1)]), deck: unknown })?.out,
    ).toEqual([
      { name: 'Preordain', count: 4, matches: 1 },
      { name: 'Arcane Signet', count: 1, matches: 1 },
    ]);
  });
});
