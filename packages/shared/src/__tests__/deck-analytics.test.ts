import { describe, expect, it } from 'vitest';
import {
  cardPerformance,
  confidenceOf,
  deckGameSamples,
  differenceInterval,
  filterGames,
  type GameSample,
  LOW_SAMPLE,
  matchupBreakdown,
  mulliganCurve,
  playDrawRates,
  rateStat,
  wilsonInterval,
} from '../domain/deck-analytics.ts';
import type { Deck } from '../schemas/deck.ts';
import type { Game, GameResult, Match } from '../schemas/match.ts';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TS = '2026-12-01T00:00:00.000Z';

const deck: Deck = {
  id: id(1),
  name: 'Burn',
  format: 'modern',
  mainboard: [
    { name: 'Lightning Bolt', count: 4 },
    { name: 'Rift Bolt', count: 4 },
    { name: 'Fire // Ice', count: 2 },
  ],
  sideboard: [{ name: 'Kor Firewalker', count: 3 }],
  createdAt: TS,
  updatedAt: TS,
  revisions: [
    {
      id: id(50),
      added: [{ name: 'Play with Fire', count: 2 }],
      removed: [{ name: 'Fire // Ice', count: 2 }],
      createdAt: TS,
    },
  ],
};

const game = (number: number, result: GameResult | undefined, extra: Partial<Game> = {}): Game => ({
  number,
  onThePlay: number % 2 === 1,
  opponentCardsSeen: [],
  ...(result ? { result } : {}),
  ...extra,
});
let seq = 100;
const match = (games: Game[], extra: Partial<Match> = {}): Match => ({
  id: id(seq++),
  startedAt: TS,
  format: 'modern',
  deckId: deck.id,
  games,
  ...extra,
});
const seen = (...names: string[]) => ({ ownCardsSeen: names.map((name) => ({ name, count: 1 })) });

/** A synthetic sample (the capture-independent shape the metrics read). */
const sample = (result: GameResult, extra: Partial<GameSample> = {}): GameSample => ({
  matchId: 'm',
  number: 1,
  onThePlay: true,
  result,
  archetypeId: null,
  inDeck: new Set(['A', 'B']),
  inHand: new Set(),
  source: 'hand',
  openingHand: null,
  mulligans: null,
  keptSize: null,
  openingLands: null,
  ...extra,
});
const times = <T>(n: number, make: () => T): T[] => Array.from({ length: n }, make);

describe('wilsonInterval', () => {
  it('matches the reference 95% score interval', () => {
    const i = wilsonInterval(7, 10);
    expect(i?.low).toBeCloseTo(0.3968, 4);
    expect(i?.high).toBeCloseTo(0.8922, 4);
  });

  it('stays inside [0, 1] and is informative at 0/n and n/n', () => {
    expect(wilsonInterval(0, 10)).toEqual({ low: 0, high: expect.closeTo(0.2775, 4) });
    expect(wilsonInterval(10, 10)).toEqual({ low: expect.closeTo(0.7225, 4), high: 1 });
  });

  it('is null without trials and narrows as the sample grows', () => {
    expect(wilsonInterval(0, 0)).toBeNull();
    const small = wilsonInterval(5, 10);
    const large = wilsonInterval(50, 100);
    expect((large?.high ?? 0) - (large?.low ?? 0)).toBeLessThan((small?.high ?? 0) - (small?.low ?? 0));
  });
});

describe('rateStat and confidence', () => {
  it('leaves draws out of the rate and of n', () => {
    expect(rateStat(3, 1, 2)).toMatchObject({ wins: 3, losses: 1, draws: 2, n: 4, rate: 0.75 });
    expect(rateStat(0, 0, 3)).toMatchObject({ n: 0, rate: null, interval: null, confidence: 'low' });
  });

  it('grades the sample: low under 10, medium under 30, high from 30', () => {
    expect([9, 10, 29, 30].map(confidenceOf)).toEqual(['low', 'medium', 'medium', 'high']);
  });
});

describe('differenceInterval', () => {
  it("matches Newcombe's worked example (56/70 vs 48/80)", () => {
    const i = differenceInterval(rateStat(56, 14), rateStat(48, 32));
    expect(i?.low).toBeCloseTo(0.0524, 3);
    expect(i?.high).toBeCloseTo(0.3339, 3);
  });

  it('is null when a side has no decided game', () => {
    expect(differenceInterval(rateStat(3, 1), rateStat(0, 0))).toBeNull();
  });
});

describe('deckGameSamples', () => {
  it('keeps only finished games of this deck, with the cards seen in the deck spelling', () => {
    const samples = deckGameSamples(deck, [
      match([game(1, 'win', seen('lightning bolt', 'Ice', 'Goblin Token')), game(2, undefined)]),
      match([game(1, 'loss')], { deckId: id(2) }),
    ]);
    expect(samples).toHaveLength(1);
    expect([...(samples[0]?.inHand ?? [])]).toEqual(['Lightning Bolt', 'Fire // Ice']);
    expect(samples[0]?.source).toBe('seen'); // an older game: only the wider record
    expect(samples[0]?.openingHand).toBeNull();
    expect(samples[0]?.mulligans).toBeNull();
    expect(samples[0]?.keptSize).toBeNull();
  });

  it('prefers the cards in hand and reads the opening hand and mulligans', () => {
    const [g] = deckGameSamples(deck, [
      match([
        game(1, 'win', {
          ...seen('Lightning Bolt', 'Rift Bolt', 'Skewer'),
          openingHand: [
            { name: 'Lightning Bolt', count: 2 },
            { name: 'Fire // Ice', count: 4 },
          ],
          mulligans: 1,
          ownCardsInHand: [{ name: 'Rift Bolt', count: 1 }],
        }),
      ]),
    ]);
    expect(g?.source).toBe('hand');
    // The opening hand is part of the cards in hand even if the record missed it.
    expect([...(g?.inHand ?? [])].sort()).toEqual(['Fire // Ice', 'Lightning Bolt', 'Rift Bolt']);
    expect([...(g?.openingHand ?? [])]).toEqual(['Lightning Bolt', 'Fire // Ice']);
    expect(g?.mulligans).toBe(1);
    expect(g?.keptSize).toBe(6); // counted from the recorded hand
  });

  it('derives the hand kept from the mulligans when the hand itself was not recorded', () => {
    const [g] = deckGameSamples(deck, [match([game(1, 'loss', { mulligans: 2 })])]);
    expect(g?.keptSize).toBe(5);
    expect(g?.openingHand).toBeNull();
  });

  it('marks games without recorded cards as not recorded (never as "nothing seen")', () => {
    const [legacy] = deckGameSamples(deck, [match([game(1, 'win')])]);
    expect(legacy?.inHand).toBeNull();
  });

  it('builds each game library from the match revision and the recorded sideboarding', () => {
    const [g1, g2, g3] = deckGameSamples(deck, [
      match(
        [
          game(1, 'win'),
          game(2, 'loss', {
            sideboardPlan: {
              in: [{ name: 'Kor Firewalker', count: 3 }],
              out: [{ name: 'Rift Bolt', count: 4 }],
            },
          }),
          game(3, 'win'),
        ],
        { deckRevisionId: id(50) },
      ),
    ]);
    expect([...(g1?.inDeck ?? [])].sort()).toEqual(['Lightning Bolt', 'Play with Fire', 'Rift Bolt']);
    expect([...(g2?.inDeck ?? [])].sort()).toEqual(['Kor Firewalker', 'Lightning Bolt', 'Play with Fire']);
    // Sideboarding not seen: the library of that game is unknown.
    expect(g3?.inDeck).toBeNull();
  });
});

describe('cardPerformance', () => {
  it('counts a card once per game whatever its copies, and splits seen / not seen', () => {
    const table = cardPerformance([
      sample('win', { inHand: new Set(['A']) }),
      sample('loss', { inHand: new Set(['B']) }),
      sample('win', { inHand: new Set(['A', 'B']) }),
    ]);
    const a = table.cards.find((c) => c.name === 'A');
    expect(a?.inHand).toMatchObject({ wins: 2, losses: 0, n: 2 });
    expect(a?.notInHand).toMatchObject({ wins: 0, losses: 1, n: 1 });
    expect(table).toMatchObject({ games: 3, withCards: 3, withOpeningHand: 0 });
  });

  it('leaves games without recorded cards out of both sides', () => {
    const table = cardPerformance([
      sample('loss', { inHand: null, source: null }),
      sample('win', { inHand: new Set(['A']) }),
    ]);
    expect(table.withCards).toBe(1);
    expect(table.cards.find((c) => c.name === 'B')?.notInHand.n).toBe(1);
    expect(table.cards.find((c) => c.name === 'A')?.notInHand.n).toBe(0);
  });

  it('never counts "not seen" in a game whose library is unknown', () => {
    const table = cardPerformance([sample('win', { inDeck: null, inHand: new Set(['A']) })]);
    expect(table.cards.map((c) => c.name)).toEqual(['A']);
  });

  it('reports Δ (IWD) with its interval only from LOW_SAMPLE decided games on each side', () => {
    const early = cardPerformance([
      ...times(LOW_SAMPLE, () => sample('win', { inHand: new Set(['A']) })),
      ...times(LOW_SAMPLE - 1, () => sample('loss', { inHand: new Set(['B']) })),
    ]).cards.find((c) => c.name === 'A');
    expect(early?.delta).toBeNull();
    expect(early?.deltaInterval).toBeNull();

    const ready = cardPerformance([
      ...times(8, () => sample('win', { inHand: new Set(['A']) })),
      ...times(2, () => sample('loss', { inHand: new Set(['A']) })),
      ...times(4, () => sample('win', { inHand: new Set(['B']) })),
      ...times(6, () => sample('loss', { inHand: new Set(['B']) })),
    ]).cards.find((c) => c.name === 'A');
    expect(ready?.delta).toBeCloseTo(0.8 - 0.4);
    expect(ready?.deltaInterval?.low).toBeLessThan(0.4);
    expect(ready?.deltaInterval?.high).toBeGreaterThan(0.4);
    expect(ready?.confidence).toBe('medium');
  });

  it('computes the opening-hand win rate only once hands are recorded', () => {
    expect(cardPerformance([sample('win', { inHand: new Set(['A']) })]).cards[0]?.openingHand).toBeNull();
    const table = cardPerformance([
      sample('win', { inHand: new Set(['A']), openingHand: new Set(['A']) }),
      sample('loss', { inHand: new Set(['A']), openingHand: new Set() }),
    ]);
    expect(table.withOpeningHand).toBe(2);
    expect(table.cards.find((c) => c.name === 'A')?.openingHand).toMatchObject({ wins: 1, losses: 0 });
  });

  it('leaves older games ("cards seen") out unless asked, and counts them apart', () => {
    const games = [
      sample('win', { inHand: new Set(['A']) }),
      sample('loss', { inHand: new Set(['A']), source: 'seen' }),
    ];
    const clean = cardPerformance(games);
    expect(clean).toMatchObject({ withCards: 1, seenOnly: 1 });
    expect(clean.cards.find((c) => c.name === 'A')?.inHand).toMatchObject({ wins: 1, losses: 0 });
    const wide = cardPerformance(games, { includeSeen: true });
    expect(wide.withCards).toBe(2);
    expect(wide.cards.find((c) => c.name === 'A')?.inHand).toMatchObject({ wins: 1, losses: 1 });
  });

  it('lists no card that only an excluded game mentions', () => {
    expect(
      cardPerformance([sample('win', { inHand: new Set(['A']), source: 'seen', inDeck: null })]).cards,
    ).toEqual([]);
  });

  it('sorts the cards most often in hand first', () => {
    const table = cardPerformance([
      sample('win', { inHand: new Set(['B']) }),
      sample('win', { inHand: new Set(['B', 'A']) }),
    ]);
    expect(table.cards.map((c) => c.name)).toEqual(['B', 'A']);
  });
});

describe('filterGames', () => {
  const games = [
    sample('win', { number: 1, onThePlay: true }),
    sample('loss', { number: 2, onThePlay: false }),
    sample('win', { number: 3, onThePlay: true }),
  ];
  it('splits game 1 from post-board games and play from draw', () => {
    expect(filterGames(games, { games: 'g1', side: 'all' })).toHaveLength(1);
    expect(filterGames(games, { games: 'post', side: 'all' })).toHaveLength(2);
    expect(filterGames(games, { games: 'post', side: 'play' }).map((g) => g.number)).toEqual([3]);
    expect(filterGames(games, { games: 'all', side: 'draw' }).map((g) => g.number)).toEqual([2]);
  });
});

describe('playDrawRates', () => {
  it('splits game results by who played first', () => {
    const rates = playDrawRates([
      sample('win', { onThePlay: true }),
      sample('loss', { onThePlay: true }),
      sample('win', { onThePlay: false }),
      sample('draw', { onThePlay: false }),
    ]);
    expect(rates.onThePlay).toMatchObject({ n: 2, rate: 0.5 });
    expect(rates.onTheDraw).toMatchObject({ n: 1, rate: 1, draws: 1 });
  });
});

describe('mulliganCurve', () => {
  it('reports nothing recorded for older games (no hand, no mulligan count)', () => {
    const curve = mulliganCurve(deckGameSamples(deck, [match([game(1, 'win', seen('Rift Bolt'))])]));
    expect(curve.recorded).toBe(0);
    expect(curve.buckets.map((b) => b.stat.n)).toEqual([0, 0, 0, 0]);
  });

  it('groups hands kept at 7, 6, 5 and 4 or fewer', () => {
    const curve = mulliganCurve([
      sample('win', { keptSize: 7 }),
      sample('loss', { keptSize: 6 }),
      sample('win', { keptSize: 5 }),
      sample('loss', { keptSize: 4 }),
      sample('loss', { keptSize: 2 }),
      sample('win', { keptSize: null }),
    ]);
    expect(curve.recorded).toBe(5);
    expect(curve.buckets.map((b) => [b.hand, b.stat.wins, b.stat.losses])).toEqual([
      ['7', 1, 0],
      ['6', 0, 1],
      ['5', 1, 0],
      ['≤4', 0, 2],
    ]);
  });
});

describe('matchupBreakdown', () => {
  it('gives each archetype its match win rate and its game win rate on the play and on the draw', () => {
    const rows = matchupBreakdown(deck.id, [
      match([game(1, 'win'), game(2, 'loss'), game(3, 'win')], {
        opponentArchetypeId: 'tron',
        result: 'win',
      }),
      match([game(1, 'loss'), game(2, 'loss')], { opponentArchetypeId: 'tron', result: 'loss' }),
      match([game(1, 'win')], { result: 'win' }),
      match([game(1, 'win')], { deckId: id(2), opponentArchetypeId: 'tron', result: 'win' }),
    ]);
    expect(rows.map((r) => r.archetypeId)).toEqual(['tron', 'unassigned']);
    expect(rows[0]?.matches).toMatchObject({ wins: 1, losses: 1, n: 2 });
    expect(rows[0]?.onThePlay).toMatchObject({ wins: 2, losses: 1 });
    expect(rows[0]?.onTheDraw).toMatchObject({ wins: 0, losses: 2 });
  });
});
