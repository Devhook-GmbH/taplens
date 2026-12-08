import { SignatureArchetypeEstimator } from '@taplens/shared';
import { describe, expect, it } from 'vitest';
import { seedArchetypes } from '../archetypes/seed';
import { toOverlayViewModel } from './view-model';

const estimator = new SignatureArchetypeEstimator(seedArchetypes);

describe('toOverlayViewModel', () => {
  it.each([
    { kind: 'unmapped' } as const,
    { kind: 'idle' } as const,
    { kind: 'contract-broken', reason: 'SyntaxError' } as const,
  ])('falls back to the idle overlay for $kind', (state) => {
    expect(toOverlayViewModel(state, estimator)).toEqual({
      status: 'idle',
      opponentCards: [],
      archetypes: [],
      draws: [],
    });
  });

  it('handles an in-game state with no cards and an empty library', () => {
    const model = toOverlayViewModel({ kind: 'in-game', opponentCards: [] }, estimator);
    expect(model).toMatchObject({ status: 'in-game', librarySize: 0, archetypes: [], draws: [] });
    expect(model.gameNumber).toBeUndefined();
  });

  it('aggregates opponent cards, estimates archetypes and computes draw odds', () => {
    const model = toOverlayViewModel(
      { kind: 'in-game', opponentCards: ['Goblin Guide', 'Lava Spike', 'Goblin Guide'] },
      estimator,
      new Map([
        ['Island', 6],
        ['Counterspell', 4],
      ]),
      { number: 2, onThePlay: false },
    );
    expect(model.status).toBe('in-game');
    expect(model.gameNumber).toBe(2);
    expect(model.opponentCards).toEqual([
      { name: 'Goblin Guide', count: 2 },
      { name: 'Lava Spike', count: 1 },
    ]);
    expect(model.archetypes[0]?.id).toBe('modern-burn');
    expect(model.librarySize).toBe(10);
    expect(model.draws[0]).toEqual({ card: 'Island', copiesLeft: 6, nextDraw: 0.6 });
  });
});
