import { SignatureArchetypeEstimator } from '@taplens/shared';
import { describe, expect, it } from 'vitest';
import { seedArchetypes } from '../archetypes/seed';
import { toOverlayViewModel } from './view-model';

const estimator = new SignatureArchetypeEstimator(seedArchetypes);

describe('toOverlayViewModel', () => {
  it('falls back to the idle overlay between games', () => {
    expect(toOverlayViewModel(null, estimator)).toEqual({
      status: 'idle',
      opponentCards: [],
      archetypes: [],
      draws: [],
    });
  });

  it('handles a game with no cards seen yet and an empty library', () => {
    const model = toOverlayViewModel({ gameNumber: 1, onThePlay: true, opponentCards: [] }, estimator);
    expect(model).toMatchObject({
      status: 'in-game',
      gameNumber: 1,
      onThePlay: true,
      librarySize: 0,
      archetypes: [],
      draws: [],
    });
  });

  it('aggregates opponent cards, estimates archetypes and computes draw odds', () => {
    const model = toOverlayViewModel(
      { gameNumber: 2, onThePlay: false, opponentCards: ['Goblin Guide', 'Lava Spike', 'Goblin Guide'] },
      estimator,
      new Map([
        ['Island', 6],
        ['Counterspell', 4],
      ]),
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
