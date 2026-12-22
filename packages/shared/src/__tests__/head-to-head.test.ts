import { describe, expect, it } from 'vitest';
import { headToHead } from '../domain/head-to-head.ts';
import type { Match } from '../schemas/match.ts';

const KEY = 'AAAAAAAAAAAAAAAAAAAAAA';
let n = 0;
const match = (over: Partial<Match>): Match => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  startedAt: `2026-12-${String(10 + n).padStart(2, '0')}T20:00:00.000Z`,
  format: 'pauper',
  games: [],
  opponentKey: KEY,
  ...over,
});

describe('headToHead (ADR-0063: by fingerprint, this device only)', () => {
  it('counts the finished matches against them, but the one shown, and names their deck last time', () => {
    const current = match({});
    const history = [
      match({ result: 'win', opponentArchetypeId: 'pauper-burn' }),
      match({ result: 'loss', opponentArchetypeId: 'pauper-affinity' }),
      match({ result: 'draw' }),
      match({}), // unfinished
      match({ result: 'win', opponentKey: 'BBBBBBBBBBBBBBBBBBBBBB' }), // another opponent
      current,
    ];
    expect(headToHead(history, KEY, current.id)).toEqual({
      wins: 1,
      losses: 1,
      draws: 1,
      last: { startedAt: history[2]?.startedAt },
    });
    expect(headToHead(history.slice(0, 2), KEY)?.last).toMatchObject({
      opponentArchetypeId: 'pauper-affinity',
    });
  });

  it('is null for an opponent never met', () => {
    expect(headToHead([match({ result: 'win' })], 'CCCCCCCCCCCCCCCCCCCCCC')).toBeNull();
    expect(headToHead([], KEY)).toBeNull();
  });
});
