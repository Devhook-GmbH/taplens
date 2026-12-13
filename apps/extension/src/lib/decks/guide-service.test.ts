import type { Deck } from '@taplens/shared';
import { describe, expect, it } from 'vitest';
import { buildGuide } from './guide-service';

const deck: Deck = {
  id: '00000000-0000-4000-8000-0000000000d1',
  name: 'Mono Red',
  format: 'pauper',
  mainboard: [{ name: 'Lava Spike', count: 4 }],
  sideboard: [{ name: 'Pyroblast', count: 3 }],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const deps = {
  now: () => new Date('2026-12-13T22:00:00.000Z'),
  newId: () => '00000000-0000-4000-8000-0000000000aa',
};
const input = {
  deckId: deck.id,
  opponentArchetypeId: 'pauper-affinity',
  inText: '2 Pyroblast',
  outText: '2 Lava Spike',
  notes: '  On the draw keep 1 more  ',
};

describe('buildGuide', () => {
  it('builds a valid guide with trimmed notes and no warnings when the plan fits the deck', () => {
    expect(buildGuide(input, deck, deps)).toEqual({
      ok: true,
      warnings: [],
      guide: {
        id: '00000000-0000-4000-8000-0000000000aa',
        deckId: deck.id,
        opponentArchetypeId: 'pauper-affinity',
        plan: { in: [{ name: 'Pyroblast', count: 2 }], out: [{ name: 'Lava Spike', count: 2 }] },
        notes: 'On the draw keep 1 more',
        updatedAt: '2026-12-13T22:00:00.000Z',
      },
    });
  });

  it('saves with warnings when the plan does not fit, refuses unreadable lists or a missing deck', () => {
    expect(buildGuide({ ...input, inText: '4 Pyroblast' }, deck, deps)).toMatchObject({
      ok: true,
      warnings: [{ kind: 'not-in-sideboard', card: 'Pyroblast' }, { kind: 'unbalanced' }],
    });
    expect(buildGuide({ ...input, outText: '0 Lava Spike' }, deck, deps)).toMatchObject({
      ok: false,
      reason: 'invalid',
      side: 'out',
    });
    expect(buildGuide(input, undefined, deps)).toEqual({ ok: false, reason: 'no-deck', problems: [] });
    expect(buildGuide({ ...input, opponentArchetypeId: '' }, deck, deps)).toMatchObject({
      ok: false,
      reason: 'invalid',
    });
  });
});
