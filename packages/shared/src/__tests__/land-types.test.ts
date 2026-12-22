import { describe, expect, it } from 'vitest';
import { deckGameSamples, landCurve } from '../domain/deck-analytics.ts';
import { landLookup, MAX_LAND_TYPES, mergeLandTypes, parseLandTypes } from '../domain/land-types.ts';
import { BRIDGE_SOURCE, BridgeEnvelopeSchema } from '../endstep/bridge.ts';
import { type PublicGameMessage, projectFrame } from '../endstep/protocol.ts';
import { EndstepMatchTracker } from '../endstep/tracker.ts';
import type { Deck } from '../schemas/deck.ts';
import type { Match } from '../schemas/match.ts';

/** ADR-0062: which of the player's own cards are lands, learnt in play, local only. */

describe('the land-type memory (parse, merge, lookup)', () => {
  it('keeps valid names and booleans only, bounded', () => {
    expect(
      parseLandTypes({ Island: true, Opt: false, '': true, X: 'yes', [`${'y'.repeat(201)}`]: true }),
    ).toEqual({
      Island: true,
      Opt: false,
    });
    for (const raw of [null, 'x', [], 42]) expect(parseLandTypes(raw)).toEqual({});
    const many = Object.fromEntries(Array.from({ length: MAX_LAND_TYPES + 5 }, (_, i) => [`C${i}`, false]));
    expect(Object.keys(parseLandTypes(many))).toHaveLength(MAX_LAND_TYPES);
  });

  it('a land never turns back into a spell (a modal double-faced card played as its land)', () => {
    const merged = mergeLandTypes({ 'Valakut Awakening': true }, [
      ['Valakut Awakening', false],
      ['Opt', false],
      ['Opt', true],
    ]);
    expect(merged).toEqual({ 'Valakut Awakening': true, Opt: true });
    const full = Object.fromEntries(Array.from({ length: MAX_LAND_TYPES }, (_, i) => [`C${i}`, false]));
    expect(mergeLandTypes(full, [['New', true]]).New).toBeUndefined(); // bounded
    expect(mergeLandTypes(full, [['C1', true]]).C1).toBe(true); // known names still upgrade
  });

  it('knows basics without learning, folds spelling, and says undefined for the unknown', () => {
    const isLand = landLookup({ 'Urza’s Saga': true, 'Lightning Bolt': false });
    expect(isLand('Snow-Covered Island')).toBe(true);
    expect(isLand("Urza's Saga")).toBe(true);
    expect(isLand('lightning bolt')).toBe(false);
    expect(isLand('Ponder')).toBeUndefined();
  });
});

describe('land types from the stream (the viewer’s own cards, in the page)', () => {
  const state = (hand: unknown[]) => ({
    type: 'GAME_STATE',
    protocolVersion: 1,
    payload: {
      players: [
        { id: '0', librarySize: 50, handSize: hand.length, hand },
        { id: '1', librarySize: 50 },
      ],
    },
  });
  const own = (hand: unknown[]) => {
    const p = projectFrame(JSON.stringify(state(hand)));
    const messages = p.kind === 'messages' ? p.messages : [];
    return messages.find(
      (m): m is Extract<PublicGameMessage, { kind: 'own-cards' }> => m.kind === 'own-cards',
    );
  };

  it('marks each own card land or not from its types; none given, nothing said', () => {
    const cards = own([
      { id: 1, name: 'Mountain', ownerId: '0', types: ['Basic', 'Land'] },
      { id: 2, name: 'Dryad Arbor', ownerId: '0', types: ['Land Creature'] },
      { id: 3, name: 'Lightning Bolt', ownerId: '0', types: ['Instant'] },
      { id: 4, name: 'Ponder', ownerId: '0' },
    ])?.cards;
    expect(cards).toEqual([
      { id: 1, name: 'Mountain', zone: 'hand', land: true },
      { id: 2, name: 'Dryad Arbor', zone: 'hand', land: true },
      { id: 3, name: 'Lightning Bolt', zone: 'hand', land: false },
      { id: 4, name: 'Ponder', zone: 'hand' },
    ]);
    const envelope = {
      source: BRIDGE_SOURCE,
      version: 1,
      kind: 'messages',
      messages: [own([{ id: 1, name: 'Mountain', ownerId: '0', types: ['Land'] }])],
    };
    expect(BridgeEnvelopeSchema.safeParse(envelope).success).toBe(true);
    const bad = {
      ...envelope,
      messages: [
        {
          kind: 'own-cards',
          seat: '0',
          librarySize: 50,
          handSize: 1,
          complete: true,
          cards: [{ id: 1, name: 'Mountain', zone: 'hand', land: 'Land' }],
        },
      ],
    };
    expect(BridgeEnvelopeSchema.safeParse(bad).success).toBe(false);
  });

  it('the tracker hands out what it learnt once, a land staying one', () => {
    const t = new EndstepMatchTracker(
      {
        now: () => new Date('2026-12-22T21:00:00.000Z'),
        newId: () => '00000000-0000-4000-8000-000000000001',
      },
      () => undefined,
    );
    t.setViewerSeat('0');
    const cards = (list: Array<{ id: number; name: string; land?: boolean }>) =>
      t.handle({
        kind: 'own-cards',
        seat: '0',
        librarySize: 50,
        handSize: list.length,
        complete: true,
        cards: list.map((c) => ({ ...c, zone: 'hand' as const })),
      });
    cards([
      { id: 1, name: 'Mountain', land: true },
      { id: 2, name: 'Valakut Awakening', land: false },
      { id: 3, name: 'Ponder' },
    ]);
    expect(t.takeLearntLands()).toEqual([
      ['Mountain', true],
      ['Valakut Awakening', false],
    ]);
    expect(t.takeLearntLands()).toEqual([]);
    cards([{ id: 9, name: 'Valakut Awakening', land: true }]); // played as its land face
    cards([{ id: 9, name: 'Valakut Awakening', land: false }]);
    expect(t.takeLearntLands()).toEqual([['Valakut Awakening', true]]);
  });
});

describe('win rate by lands in the opening hand (Deck Deep Dive)', () => {
  const deck: Deck = {
    id: '00000000-0000-4000-8000-0000000000d1',
    name: 'Burn',
    format: 'modern',
    mainboard: [
      { name: 'Mountain', count: 20 },
      { name: 'Lightning Bolt', count: 4 },
      { name: 'Inspiring Vantage', count: 4 },
    ],
    sideboard: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
  const game = (n: number, result: 'win' | 'loss', hand: Array<[string, number]>) => ({
    number: n,
    onThePlay: true,
    result,
    opponentCardsSeen: [],
    openingHand: hand.map(([name, count]) => ({ name, count })),
  });
  const match = (i: number, games: ReturnType<typeof game>[]): Match => ({
    id: `00000000-0000-4000-8000-00000000000${i}`,
    startedAt: `2026-12-0${i}T20:00:00.000Z`,
    format: 'modern',
    deckId: deck.id,
    games,
  });
  const matches = [
    match(1, [
      game(1, 'win', [
        ['Mountain', 2],
        ['Lightning Bolt', 5],
      ]),
    ]),
    match(2, [
      game(1, 'loss', [
        ['Mountain', 1],
        ['Lightning Bolt', 6],
      ]),
    ]),
    match(3, [
      game(1, 'win', [
        ['Mountain', 2],
        ['Inspiring Vantage', 2],
        ['Lightning Bolt', 3],
      ]),
    ]),
  ];

  it('counts the lands of each kept hand, skipping a hand with a card not known yet', () => {
    const basicsOnly = landCurve(deckGameSamples(deck, matches, landLookup({ 'Lightning Bolt': false })));
    expect(basicsOnly.recorded).toBe(2); // Inspiring Vantage not learnt yet: that hand waits
    const learnt = landCurve(
      deckGameSamples(deck, matches, landLookup({ 'Lightning Bolt': false, 'Inspiring Vantage': true })),
    );
    expect(learnt.recorded).toBe(3);
    expect(learnt.buckets.map((b) => [b.lands, b.stat.n, b.stat.wins])).toEqual([
      ['0–1', 1, 0],
      ['2', 1, 1],
      ['3', 0, 0],
      ['4+', 1, 1],
    ]);
  });

  it('without any land knowledge, nothing is counted (no guess)', () => {
    expect(landCurve(deckGameSamples(deck, matches)).recorded).toBe(0);
  });
});
