import { describe, expect, it } from 'vitest';
import { type ImportRow, matchFromRow, planHistoryImport, type Tombstone } from '../domain/history-import.ts';
import { HistoryRowSchema } from '../endstep/bridge.ts';
import { projectHistoryPage } from '../endstep/history-projection.ts';
import { type Match, MatchSchema } from '../schemas/match.ts';

/** ADR-0063: the player's past matches from the client's history, never twice. */

const KEY_A = 'AAAAAAAAAAAAAAAAAAAAAA';
const KEY_B = 'BBBBBBBBBBBBBBBBBBBBBB';
let n = 0;
const newId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const row = (over: Partial<ImportRow> = {}): ImportRow => ({
  id: 'h-1',
  startedAt: '2026-12-20T20:00:00.000Z',
  endedAt: '2026-12-20T20:30:00.000Z',
  result: 'win',
  format: 'pauper',
  ranked: true,
  opponentKey: KEY_A,
  ...over,
});
const recorded = (over: Partial<Match> = {}): Match => ({
  id: '00000000-0000-4000-8000-0000000000aa',
  startedAt: '2026-12-20T20:03:00.000Z',
  endedAt: '2026-12-20T20:29:00.000Z',
  format: 'other',
  games: [{ number: 1, onThePlay: true, result: 'win', opponentCardsSeen: ['Counterspell'] }],
  result: 'win',
  opponentKey: KEY_A,
  ...over,
});

describe('projectHistoryPage (in the page, before the bridge)', () => {
  const page = {
    matches: [
      {
        id: 'h-1',
        createdAt: '2026-12-20T20:00:00Z',
        endedAt: '2026-12-20T20:30:00Z',
        result: 'won',
        formatId: 'Pauper',
        stakes: 'ranked',
        score: { you: 2, opponent: 1 },
        deckId: '00000000-0000-4000-8000-0000000000d1',
        deckName: 'Faeries',
        opponent: { username: 'Malpelo96', userId: 'u-9', rating: 1610 },
        chat: 'gg',
      },
      { id: 'h-2', createdAt: '2026-12-20T21:00:00Z', result: 'abandoned' }, // no result: left out
      { id: 'h-3', createdAt: 'yesterday', result: 'lost' }, // no date: left out
      'nonsense',
    ],
    nextCursor: 'cursor-2',
  };

  it('keeps the allow-listed fields of finished matches, and the next cursor', () => {
    const projected = projectHistoryPage(page);
    expect(projected).toEqual({
      rows: [
        {
          id: 'h-1',
          startedAt: '2026-12-20T20:00:00.000Z',
          endedAt: '2026-12-20T20:30:00.000Z',
          result: 'win',
          format: 'pauper',
          ranked: true,
          won: 2,
          lost: 1,
          clientDeckId: '00000000-0000-4000-8000-0000000000d1',
          opponent: 'Malpelo96',
        },
      ],
      next: 'cursor-2',
    });
    expect(JSON.stringify(projected)).not.toMatch(/u-9|1610|gg|Faeries/);
    for (const r of projected?.rows ?? []) expect(HistoryRowSchema.parse(r)).toEqual(r);
  });

  it('nothing from a shape it does not know; the last page has no cursor', () => {
    expect(projectHistoryPage(null)).toBeNull();
    expect(projectHistoryPage({ items: [] })).toBeNull();
    expect(projectHistoryPage({ matches: [], nextCursor: null })).toEqual({ rows: [], next: null });
    expect(HistoryRowSchema.safeParse({ ...row(), opponent: 'Ann', userId: 'u' }).success).toBe(false);
  });
});

describe('planHistoryImport', () => {
  it('adds a match never recorded here: results only, the opponent as a fingerprint', () => {
    const { add, fill } = planHistoryImport([row()], [], [], newId);
    expect(fill).toEqual([]);
    expect(add).toHaveLength(1);
    expect(MatchSchema.parse(add[0])).toEqual(add[0]);
    expect(add[0]).toMatchObject({
      origin: 'history',
      games: [],
      result: 'win',
      endstepHistoryId: 'h-1',
      opponentKey: KEY_A,
    });
  });

  it('never adds a row twice: already imported, or within one page', () => {
    const first = matchFromRow(row(), newId());
    expect(planHistoryImport([row()], [first], [], newId).add).toEqual([]);
    expect(planHistoryImport([row(), row()], [], [], newId).add).toHaveLength(1);
  });

  it('completes the recorded twin instead of adding it: same opponent, same result, close in time', () => {
    const { add, fill } = planHistoryImport([row()], [recorded()], [], newId);
    expect(add).toEqual([]);
    expect(fill).toEqual([
      { ...recorded(), endstepHistoryId: 'h-1', ranked: true, format: 'pauper', formatSource: 'protocol' },
    ]);
  });

  it('is no twin: another opponent, another result, a rematch, or too far apart', () => {
    for (const other of [
      recorded({ opponentKey: KEY_B }),
      recorded({ result: 'loss' }),
      recorded({ startedAt: '2026-12-20T20:35:00.000Z', endedAt: '2026-12-20T20:50:00.000Z' }), // after it ended
      recorded({ startedAt: '2026-12-20T22:30:00.000Z', endedAt: undefined as never }),
    ])
      expect(planHistoryImport([row()], [other], [], newId).add).toHaveLength(1);
  });

  it('without both fingerprints (a match recorded before them), only within 15 minutes', () => {
    const { opponentKey: _k, ...older } = recorded();
    expect(planHistoryImport([row()], [older], [], newId).fill).toHaveLength(1);
    expect(
      planHistoryImport([row()], [{ ...older, startedAt: '2026-12-20T20:20:00.000Z' }], [], newId).add,
    ).toHaveLength(1);
  });

  it('pairs each recorded match once, the nearest row first', () => {
    const rows = [
      row({ id: 'far', startedAt: '2026-12-20T19:00:00.000Z', endedAt: undefined }),
      row({ id: 'near' }),
    ];
    const { add, fill } = planHistoryImport(rows, [recorded()], [], newId);
    expect(fill.map((m) => m.endstepHistoryId)).toEqual(['near']);
    expect(add.map((m) => m.endstepHistoryId)).toEqual(['far']);
  });

  it('never brings back a match the player deleted, by its history id or as its twin', () => {
    const byId: Tombstone = { startedAt: '2026-12-20T20:00:00.000Z', endstepHistoryId: 'h-1' };
    const asTwin: Tombstone = { startedAt: '2026-12-20T20:03:00.000Z', result: 'win', opponentKey: KEY_A };
    expect(planHistoryImport([row()], [], [byId], newId)).toEqual({ add: [], fill: [] });
    expect(planHistoryImport([row()], [], [asTwin], newId)).toEqual({ add: [], fill: [] });
  });
});
