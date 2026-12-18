import type { Match, SideboardGuide } from '@taplens/shared';
import { describe, expect, it, vi } from 'vitest';
import { releaseCustomArchetype } from './custom-archetype-service';

const CUSTOM = 'custom:pioneer:ramp0001';
const match = (id: string, opponentArchetypeId?: string): Match => ({
  id,
  startedAt: '2026-12-18T10:00:00.000Z',
  format: 'pioneer',
  ...(opponentArchetypeId ? { opponentArchetypeId } : {}),
  games: [{ number: 1, onThePlay: true, result: 'win', opponentCardsSeen: [] }],
  result: 'win',
});
const guide = (id: string, opponentArchetypeId: string) =>
  ({ id, deckId: 'd1', opponentArchetypeId }) as unknown as SideboardGuide;

const setup = (live: unknown[] = []) => {
  const saved: Match[] = [];
  const removed: string[] = [];
  let stored = live;
  const deps = {
    matches: {
      list: async () => [match('m1', CUSTOM), match('m2', 'pioneer-rakdos-midrange'), match('m3', CUSTOM)],
      save: async (m: Match) => saved.push(m),
    },
    guides: {
      listAll: async () => [guide('g1', CUSTOM), guide('g2', 'pioneer-rakdos-midrange')],
      remove: async (id: string) => void removed.push(id),
    },
    live: {
      getValue: async () => stored,
      setValue: vi.fn(async (value: unknown[]) => {
        stored = value;
      }),
    },
  };
  return { deps, saved, removed, stored: () => stored };
};

describe('deleting one of the player’s deck names (ADR-0055)', () => {
  it('files its matches under "Other", deletes its guides, forgets live swaps against it', async () => {
    const entry = (matchId: string, opponentArchetypeId: string) => ({
      matchId,
      deckId: '00000000-0000-4000-8000-0000000000d1',
      format: 'pioneer',
      opponentArchetypeId,
      game: 2,
      in: [],
      out: [],
      at: '2026-12-18T10:00:00.000Z',
    });
    const { deps, saved, removed, stored } = setup([
      entry('00000000-0000-4000-8000-000000000001', CUSTOM),
      entry('00000000-0000-4000-8000-000000000002', 'pioneer-rakdos-midrange'),
    ]);
    const result = await releaseCustomArchetype(CUSTOM, deps);
    expect(result).toEqual({ matches: ['m1', 'm3'], guides: ['g1'] });
    expect(saved.map((m) => [m.id, m.opponentArchetypeId])).toEqual([
      ['m1', 'other'],
      ['m3', 'other'],
    ]);
    expect(removed).toEqual(['g1']);
    expect(stored()).toEqual([entry('00000000-0000-4000-8000-000000000002', 'pioneer-rakdos-midrange')]);
  });

  it('never touches a catalogue archetype or "Other"', async () => {
    for (const id of ['pioneer-rakdos-midrange', 'other']) {
      const { deps, saved, removed } = setup();
      expect(await releaseCustomArchetype(id, deps)).toEqual({ matches: [], guides: [] });
      expect(saved).toEqual([]);
      expect(removed).toEqual([]);
      expect(deps.live.setValue).not.toHaveBeenCalled();
    }
  });
});
