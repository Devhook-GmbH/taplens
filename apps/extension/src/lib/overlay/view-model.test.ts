import { MetagameClassifier } from '@taplens/shared';
import { describe, expect, it } from 'vitest';
import { seedCatalogue } from '../metagame/seed';
import { estimateScope, toOverlayViewModel, toSpectatorViewModel } from './view-model';

const estimator = new MetagameClassifier(seedCatalogue);

describe('toOverlayViewModel', () => {
  it('falls back to the idle overlay between games', () => {
    expect(toOverlayViewModel(null, estimator)).toEqual({
      status: 'idle',
      opponentCards: [],
      archetypes: [],
      draws: [],
    });
  });

  it('handles a game with no cards seen yet and no exact library (says why, shows no numbers)', () => {
    const model = toOverlayViewModel(
      { gameNumber: 1, onThePlay: true, phase: 'playing', opponentCards: [] },
      estimator,
    );
    expect(model).toMatchObject({
      status: 'in-game',
      gameNumber: 1,
      onThePlay: true,
      drawsUnavailable: 'no-deck',
      archetypes: [],
      draws: [],
    });
    expect(model.librarySize).toBeUndefined();
    const paused = toOverlayViewModel(
      { gameNumber: 1, onThePlay: true, phase: 'playing', opponentCards: [] },
      estimator,
      { status: 'unavailable', reason: 'order-known' },
    );
    expect(paused.drawsUnavailable).toBe('order-known');
  });

  it('aggregates opponent cards, estimates archetypes and computes draw odds', () => {
    const model = toOverlayViewModel(
      {
        gameNumber: 2,
        onThePlay: false,
        phase: 'playing',
        opponentCards: ['Goblin Guide', 'Lava Spike', 'Goblin Guide'],
      },
      estimator,
      {
        status: 'exact',
        // 11 in the library, one of them a bottomed card that is not among the next draws.
        librarySize: 11,
        pool: [
          ['Counterspell', 4],
          ['Island', 6],
        ],
      },
    );
    expect(model.status).toBe('in-game');
    expect(model.gameNumber).toBe(2);
    expect(model.opponentCards).toEqual([
      { name: 'Goblin Guide', count: 2 },
      { name: 'Lava Spike', count: 1 },
    ]);
    expect(model.archetypes[0]?.id).toBe('modern-burn');
    expect(model.librarySize).toBe(11);
    expect(model.drawsUnavailable).toBeUndefined();
    expect(model.draws[0]).toEqual({ card: 'Island', copiesLeft: 6, nextDraw: 0.6 });
  });

  it('adds the sideboard plan from game 2 or between games only', () => {
    const guide = {
      archetypeName: 'Burn',
      guide: {
        id: '00000000-0000-4000-8000-000000000001',
        deckId: '00000000-0000-4000-8000-000000000002',
        opponentArchetypeId: 'modern-burn',
        plan: { in: [{ name: 'Kor Firewalker', count: 2 }], out: [{ name: 'Opt', count: 2 }] },
        notes: 'Side out cantrips',
        updatedAt: '2026-12-13T22:00:00.000Z',
      },
    };
    const game1 = toOverlayViewModel(
      { gameNumber: 1, onThePlay: true, phase: 'playing', opponentCards: ['Goblin Guide'] },
      estimator,
      undefined,
      guide,
    );
    expect(game1.sideboard).toBeUndefined();
    const between = toOverlayViewModel(
      { gameNumber: 2, onThePlay: true, phase: 'between', opponentCards: ['Goblin Guide'] },
      estimator,
      undefined,
      guide,
    );
    expect(between).toMatchObject({
      between: true,
      sideboard: {
        archetype: 'Burn',
        in: [{ name: 'Kor Firewalker', count: 2 }],
        notes: 'Side out cantrips',
      },
    });
    const game2 = toOverlayViewModel(
      { gameNumber: 2, onThePlay: false, phase: 'playing', opponentCards: [] },
      estimator,
      undefined,
      guide,
    );
    expect(game2.sideboard?.archetype).toBe('Burn');
    expect(game2.between).toBeUndefined();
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
    const game = {
      gameNumber: 1,
      onThePlay: true,
      phase: 'playing' as const,
      opponentCards: ['Lightning Bolt'],
    };
    const anyFormat = toOverlayViewModel(game, estimator).archetypes.map((a) => a.id);
    const pauper = toOverlayViewModel({ ...game, format: 'pauper' }, estimator).archetypes.map((a) => a.id);
    expect(anyFormat.length).toBeGreaterThan(0);
    expect(pauper.every((id) => id.startsWith('pauper-'))).toBe(true);
  });

  it("adds the active deck, cards drawn, format, the player's correction and every remaining card", () => {
    const pool: Array<readonly [string, number]> = Array.from({ length: 12 }, (_, i) => [`Card ${i}`, 1]);
    const model = toOverlayViewModel(
      { gameNumber: 1, onThePlay: false, phase: 'playing', opponentCards: ['Island'], format: 'pauper' },
      estimator,
      { status: 'exact', librarySize: 52, pool },
      null,
      {
        deck: { name: 'Kuldotha Red', size: 60 },
        override: { id: 'pauper-dimir-terror', name: 'Dimir Terror' },
        options: [{ id: 'pauper-dimir-terror', name: 'Dimir Terror' }],
      },
    );
    expect(model).toMatchObject({
      deckName: 'Kuldotha Red',
      cardsDrawn: 8,
      format: 'pauper',
      archetypeOverride: { id: 'pauper-dimir-terror', name: 'Dimir Terror' },
      archetypeOptions: [{ id: 'pauper-dimir-terror', name: 'Dimir Terror' }],
    });
    expect(model.draws).toHaveLength(12); // no cap: the column scrolls
  });

  it('omits cards drawn without exact odds or with a deck smaller than the library', () => {
    const game = { gameNumber: 2, onThePlay: true, phase: 'playing', opponentCards: [] } as const;
    const deck = { name: 'Mono Red', size: 60 };
    expect(toOverlayViewModel(game, estimator, undefined, null, { deck }).cardsDrawn).toBeUndefined();
    expect(
      toOverlayViewModel(game, estimator, { status: 'exact', librarySize: 70, pool: [] }, null, { deck })
        .cardsDrawn,
    ).toBeUndefined();
    expect(
      toOverlayViewModel(game, estimator, undefined, null, { options: [] }).archetypeOptions,
    ).toBeUndefined();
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
      draws: [],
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
