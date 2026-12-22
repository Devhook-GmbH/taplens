import { landLookup, MetagameClassifier } from '@taplens/shared';
import type { GameSnapshot } from '@taplens/shared/endstep/tracker';
import { describe, expect, it } from 'vitest';
import { seedCatalogue } from '../metagame/seed';
import type { OwnDeckState } from '../tracking/endstep-tracking';
import { estimateScope, toOverlayViewModel, toSpectatorViewModel } from './view-model';

const estimator = new MetagameClassifier(seedCatalogue);
const game = (over: Partial<GameSnapshot> = {}): GameSnapshot => ({
  matchId: '00000000-0000-4000-8000-00000000aa01',
  gameNumber: 1,
  onThePlay: true,
  phase: 'playing',
  opponentCards: [],
  ownCards: [],
  ...over,
});
const deck = (over: Partial<OwnDeckState> = {}): OwnDeckState => ({
  source: 'client',
  deckId: '00000000-0000-4000-8000-000000000002',
  name: 'Mono Blue',
  badge: { kind: 'synced' },
  mainboard: [
    { name: 'Island', count: 6 },
    { name: 'Counterspell', count: 4 },
    { name: 'Brazen Borrower', count: 1 },
  ],
  ...over,
});
const guide = {
  id: '00000000-0000-4000-8000-000000000001',
  deckId: '00000000-0000-4000-8000-000000000002',
  opponentArchetypeId: 'modern-burn',
  plan: { in: [{ name: 'Kor Firewalker', count: 2 }], out: [{ name: 'Opt', count: 2 }] },
  notes: 'Side out cantrips',
  updatedAt: '2026-12-13T22:00:00.000Z',
};

describe('toOverlayViewModel', () => {
  it('falls back to the idle overlay between matches', () => {
    expect(toOverlayViewModel(null, estimator)).toEqual({
      status: 'idle',
      opponentCards: [],
      archetypes: [],
    });
  });

  it('without a deck list: the cards drawn and played, the reason there are no odds, no numbers', () => {
    const model = toOverlayViewModel(game({ ownCards: [{ name: 'Island', count: 2 }] }), estimator);
    expect(model).toMatchObject({
      status: 'in-game',
      drawsUnavailable: 'no-deck',
      ownCards: [{ name: 'Island', count: 2 }],
      archetypes: [],
    });
    expect(model.deck).toBeUndefined();
  });

  it('one row per card with exact odds, in a stable order; empty rows stay, without odds', () => {
    const model = toOverlayViewModel(
      game({
        ownCards: [
          { name: 'Brazen Borrower', count: 1 },
          { name: 'Island', count: 1 },
        ],
      }),
      estimator,
      {
        status: 'exact',
        librarySize: 9,
        pool: [
          ['Counterspell', 4],
          ['island', 5],
        ],
      },
      { deck: deck() },
    );
    expect(model.deck).toEqual({
      name: 'Mono Blue',
      badge: { kind: 'synced' },
      librarySize: 9,
      total: 11,
      rows: [
        { card: 'Island', total: 6, left: 5, nextDraw: 5 / 9 },
        { card: 'Counterspell', total: 4, left: 4, nextDraw: 4 / 9 },
        { card: 'Brazen Borrower', total: 1, left: 0, nextDraw: 0 },
      ],
    });
    expect(model.drawsUnavailable).toBeUndefined();
    expect(model.ownCards).toBeUndefined();
  });

  it('says the record against this opponent from earlier matches, and their deck last time (ADR-0063)', () => {
    const met = toOverlayViewModel(game(), estimator, undefined, {
      headToHead: { wins: 2, losses: 1, draws: 0, lastArchetype: 'Affinity' },
    });
    expect(met.headToHead).toEqual({ record: '2–1', lastArchetype: 'Affinity' });
    const drawn = toOverlayViewModel(game(), estimator, undefined, {
      headToHead: { wins: 1, losses: 1, draws: 1 },
    });
    expect(drawn.headToHead).toEqual({ record: '1–1–1' });
    expect(toOverlayViewModel(game(), estimator, undefined, { headToHead: null })).not.toHaveProperty(
      'headToHead',
    );
  });

  it('the chance the next draw is a land, once every card left is known (ADR-0062)', () => {
    const library = {
      status: 'exact' as const,
      librarySize: 9,
      pool: [
        ['Counterspell', 4],
        ['island', 5],
      ] as Array<[string, number]>,
    };
    const known = toOverlayViewModel(game(), estimator, library, {
      deck: deck(),
      isLand: landLookup({ Counterspell: false }),
    });
    expect(known.deck?.landOdds).toBe(5 / 9);
    // Counterspell not learnt yet: no number at all rather than a guess.
    const unknown = toOverlayViewModel(game(), estimator, library, { deck: deck(), isLand: landLookup({}) });
    expect(unknown.deck).not.toHaveProperty('landOdds');
    // No draw odds, no land odds either.
    const none = toOverlayViewModel(
      game(),
      estimator,
      { status: 'unavailable', reason: 'attached-late' },
      { deck: deck(), isLand: landLookup({ Counterspell: false }) },
    );
    expect(none.deck).not.toHaveProperty('landOdds');
    const empty = toOverlayViewModel(
      game(),
      estimator,
      { ...library, librarySize: 0, pool: [] },
      {
        deck: deck(),
        isLand: landLookup({}),
      },
    );
    expect(empty.deck).not.toHaveProperty('landOdds');
  });

  it('never carries a revision (+X/−Y) badge into the overlay; exact and synced stay', () => {
    const library = { status: 'unavailable', reason: 'waiting' } as const;
    const revised = toOverlayViewModel(game(), estimator, library, {
      deck: deck({ badge: { kind: 'revision', added: 0, removed: 1 } }),
    });
    expect(revised.deck?.name).toBe('Mono Blue');
    expect(revised.deck).not.toHaveProperty('badge');
    const exact = toOverlayViewModel(game(), estimator, library, {
      deck: deck({ badge: { kind: 'exact' } }),
    });
    expect(exact.deck?.badge).toEqual({ kind: 'exact' });
  });

  it('a partly known library order keeps every draw chance, flagged approximate (never hidden)', () => {
    const model = toOverlayViewModel(
      game({ ownCards: [{ name: 'Island', count: 1 }] }),
      estimator,
      // After a scry to the bottom: the composition is still known, its order no longer random.
      {
        status: 'approximate',
        librarySize: 10,
        pool: [
          ['Counterspell', 4],
          ['Island', 5],
          ['Brazen Borrower', 1],
        ],
      },
      { deck: deck() },
    );
    expect(model.orderPartlyKnown).toBe(true);
    expect(model.drawsUnavailable).toBeUndefined();
    expect(model.deck?.librarySize).toBe(10);
    expect(model.deck?.rows).toEqual([
      { card: 'Island', total: 6, left: 5, nextDraw: 5 / 10 },
      { card: 'Counterspell', total: 4, left: 4, nextDraw: 4 / 10 },
      { card: 'Brazen Borrower', total: 1, left: 1, nextDraw: 1 / 10 },
    ]);
  });

  it('marks the opponent cards only revealed so far, and estimates from them too', () => {
    const model = toOverlayViewModel(
      game({
        opponentCards: ['Island', 'Tolarian Terror'],
        opponentRevealed: ['Tolarian Terror'],
        format: 'pauper',
      }),
      estimator,
    );
    expect(model.opponentCards).toEqual([
      { name: 'Island', count: 1 },
      { name: 'Tolarian Terror', count: 1, signature: true, revealed: true },
    ]);
    expect(model.archetypes[0]?.name).toBe('Dimir Terror');
  });

  it('without exact odds: copies left from the cards seen, and why there are no odds', () => {
    const model = toOverlayViewModel(
      game({
        gameNumber: 2,
        ownCards: [
          { name: 'Counterspell', count: 2 },
          { name: 'Ponder', count: 1 },
        ],
      }),
      estimator,
      { status: 'unavailable', reason: 'not-game-one' },
      { deck: deck({ name: null }) },
    );
    expect(model.deck).toMatchObject({ librarySize: 9, total: 11 });
    expect(model.deck?.name).toBeUndefined();
    expect(model.deck?.rows[1]).toEqual({ card: 'Counterspell', total: 4, left: 2 });
    expect(model.drawsUnavailable).toBe('not-game-one');
    expect(
      toOverlayViewModel(game(), estimator, undefined, { deck: deck() }).deck?.librarySize,
    ).toBeUndefined();
  });

  it('aggregates opponent cards, marks the likely archetype’s signature cards, estimates in scope', () => {
    const model = toOverlayViewModel(
      game({ opponentCards: ['Goblin Guide', 'Lava Spike', 'Goblin Guide', 'Mountain'] }),
      estimator,
      undefined,
      { scope: { format: 'modern' } },
    );
    expect(model.archetypes[0]?.id).toBe('modern-burn');
    expect(model.archetypes.slice(1).every((a) => a.confidence >= 0.01)).toBe(true); // no 0 % noise
    expect(model.format).toBe('modern');
    expect(model.opponentCards).toEqual([
      { name: 'Goblin Guide', count: 2, signature: true },
      { name: 'Lava Spike', count: 1, signature: true },
      { name: 'Mountain', count: 1 },
    ]);
  });

  it('shows the opponent’s copies as the tracker counts them (ADR-0034); the estimate stays the same', () => {
    const cards = ['Goblin Guide', 'Lava Spike', 'Mountain'];
    const scope = { scope: { format: 'modern' } } as const;
    const single = toOverlayViewModel(game({ opponentCards: cards }), estimator, undefined, scope);
    const model = toOverlayViewModel(
      game({
        opponentCards: cards,
        // Spelt as the client did: matched by card key, like every other mark.
        opponentCopies: [
          { name: 'goblin guide', count: 3 },
          { name: 'Mountain', count: 2 },
        ],
        opponentRevealed: ['Lava Spike'],
      }),
      estimator,
      undefined,
      scope,
    );
    expect(model.opponentCards).toEqual([
      { name: 'Goblin Guide', count: 3, signature: true },
      { name: 'Lava Spike', count: 1, signature: true, revealed: true },
      { name: 'Mountain', count: 2 },
    ]);
    // The classifier weighs which cards were seen, not how many copies: more copies never inflate it.
    expect(model.archetypes).toEqual(single.archetypes);
  });

  it('adds the sideboard plan (guide and learnt swaps) from game 2 or between games only', () => {
    const sideboard = {
      archetype: 'Burn',
      guide,
      learned: {
        matches: 2,
        at: '2026-12-12T10:00:00.000Z',
        in: [{ name: 'Timely Reinforcements', count: 1, matches: 2 }],
        out: [],
      },
    };
    expect(toOverlayViewModel(game(), estimator, undefined, { sideboard }).sideboard).toBeUndefined();
    const between = toOverlayViewModel(game({ gameNumber: 2, phase: 'between' }), estimator, undefined, {
      sideboard,
    });
    expect(between).toMatchObject({
      between: true,
      sideboard: {
        archetype: 'Burn',
        guide: { in: [{ name: 'Kor Firewalker', count: 2 }], notes: 'Side out cantrips' },
        learned: { matches: 2, in: [{ name: 'Timely Reinforcements', count: 1 }], out: [] },
      },
    });
    const learntOnly = toOverlayViewModel(game({ gameNumber: 2 }), estimator, undefined, {
      sideboard: { ...sideboard, guide: null },
    });
    expect(learntOnly.sideboard?.guide).toBeUndefined();
    expect(learntOnly.between).toBeUndefined();
    const nothing = toOverlayViewModel(game({ gameNumber: 2 }), estimator, undefined, {
      sideboard: { archetype: 'Burn', guide: null, learned: null },
    });
    expect(nothing.sideboard).toBeUndefined();
  });

  it('between games: always a plan once the archetype is known, with this match’s swaps (ADR-0032)', () => {
    const none = { archetype: 'Burn', guide: null, learned: null };
    const swaps = {
      game: 2,
      in: [{ name: 'Kor Firewalker', count: 2 }],
      out: [{ name: 'Preordain', count: 2 }],
    };
    // Between games, nothing saved yet: an empty plan, so the player sees tracking is on.
    expect(
      toOverlayViewModel(game({ gameNumber: 2, phase: 'between' }), estimator, undefined, { sideboard: none })
        .sideboard,
    ).toEqual({ archetype: 'Burn', empty: true });
    // Confirmed in the client: this match's swaps, in game 2 as well.
    expect(
      toOverlayViewModel(game({ gameNumber: 2, phase: 'between', swaps }), estimator, undefined, {
        sideboard: none,
      }).sideboard,
    ).toEqual({ archetype: 'Burn', empty: true, thisMatch: swaps });
    expect(
      toOverlayViewModel(game({ gameNumber: 2, swaps }), estimator, undefined, { sideboard: none }).sideboard,
    ).toEqual({ archetype: 'Burn', empty: true, thisMatch: swaps });
    // With a guide: not empty. Without a known archetype: nothing at all.
    expect(
      toOverlayViewModel(game({ gameNumber: 2, phase: 'between' }), estimator, undefined, {
        sideboard: { ...none, guide },
      }).sideboard?.empty,
    ).toBeUndefined();
    expect(
      toOverlayViewModel(game({ gameNumber: 2, phase: 'between', swaps }), estimator).sideboard,
    ).toBeUndefined();
  });

  it('marks the opponent cards seen only in earlier games of the match, with those games', () => {
    const model = toOverlayViewModel(
      game({
        gameNumber: 3,
        opponentCards: ['Lightning Bolt', 'Goblin Guide', 'Fireblast'],
        opponentEarlier: [
          { name: 'lightning bolt', games: [1] },
          { name: 'Goblin Guide', games: [1, 2] },
        ],
      }),
      estimator,
    );
    expect(model.opponentCards.map(({ name, earlier }) => [name, earlier])).toEqual([
      ['Lightning Bolt', [1]],
      ['Goblin Guide', [1, 2]],
      ['Fireblast', undefined],
    ]);
    // The estimate still reads every card of the match.
    expect(model.archetypes[0]?.name).toBe(
      toOverlayViewModel(game({ opponentCards: ['Lightning Bolt', 'Goblin Guide', 'Fireblast'] }), estimator)
        .archetypes[0]?.name,
    );
  });

  it('the player’s correction wins: no signature marks, options offered only when there are some', () => {
    const model = toOverlayViewModel(
      game({ opponentCards: ['Island'], format: 'pauper' }),
      estimator,
      undefined,
      {
        override: { id: 'pauper-dimir-terror', name: 'Dimir Terror' },
        options: [{ id: 'pauper-dimir-terror', name: 'Dimir Terror' }],
      },
    );
    expect(model).toMatchObject({
      format: 'pauper',
      archetypeOverride: { id: 'pauper-dimir-terror', name: 'Dimir Terror' },
      archetypeOptions: [{ id: 'pauper-dimir-terror', name: 'Dimir Terror' }],
    });
    expect(model.opponentCards.some((c) => c.signature)).toBe(false);
    expect(
      toOverlayViewModel(game(), estimator, undefined, { options: [] }).archetypeOptions,
    ).toBeUndefined();
  });
});

describe('estimateScope', () => {
  it('restricts estimates to a detected format only', () => {
    expect(estimateScope(null)).toEqual({});
    expect(estimateScope({})).toEqual({});
    expect(estimateScope({ format: 'other' })).toEqual({});
    expect(estimateScope({ format: 'pauper' })).toEqual({ format: 'pauper' });
  });

  it('a detected format keeps other formats’ archetypes out of the overlay', () => {
    const g = game({ opponentCards: ['Lightning Bolt'] });
    const anyFormat = toOverlayViewModel(g, estimator).archetypes.map((a) => a.id);
    const pauper = toOverlayViewModel({ ...g, format: 'pauper' }, estimator).archetypes.map((a) => a.id);
    expect(anyFormat.length).toBeGreaterThan(0);
    expect(pauper.every((id) => id.startsWith('pauper-'))).toBe(true);
  });
});

describe('toSpectatorViewModel (spectator mode: never recorded, no odds)', () => {
  it('shows each player’s public cards with copies, and nothing of the player’s own panel', () => {
    const model = toSpectatorViewModel({
      gameNumber: 2,
      phase: 'playing',
      seats: [{ seat: '1', cards: ['Opt', 'Island'] }],
    });
    expect(model).toEqual({
      status: 'in-game',
      gameNumber: 2,
      opponentCards: [],
      archetypes: [],
      spectator: {
        players: [
          { number: 1, cards: [] },
          {
            number: 2,
            cards: [
              { name: 'Opt', count: 1 },
              { name: 'Island', count: 1 },
            ],
          },
        ],
      },
    });
    expect(model).not.toHaveProperty('drawsUnavailable');
    expect(model).not.toHaveProperty('onThePlay');
  });

  it('between games and before any game: the notice stays, no cards are kept', () => {
    expect(toSpectatorViewModel({ gameNumber: 3, phase: 'between', seats: [] })).toMatchObject({
      status: 'in-game',
      gameNumber: 3,
      between: true,
    });
    const waiting = toSpectatorViewModel({ gameNumber: 1, phase: 'waiting', seats: [] });
    expect(waiting.status).toBe('idle');
    expect(waiting.spectator?.players.every((p) => p.cards.length === 0)).toBe(true);
  });
});
