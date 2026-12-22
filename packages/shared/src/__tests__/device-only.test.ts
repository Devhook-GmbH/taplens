import { describe, expect, it } from 'vitest';
import {
  collapseTwin,
  DEVICE_ONLY_MATCH_FIELDS,
  forBackup,
  fullerMatch,
  keepDeviceOnly,
  withoutDeviceOnly,
} from '../domain/device-only.ts';
import { createBackup } from '../domain/history.ts';
import { telemetryEventsFor } from '../domain/telemetry-events.ts';
import { type Match, MatchSchema } from '../schemas/match.ts';

/** ADR-0063: the client's ids, the opponent's fingerprint and the rating never leave the device. */

const ENDSTEP_ID = '11111111-2222-4333-8444-555555555555';
const KEY = 'AbCdEfGhIjKlMnOpQrStUv';
const local = (over: Partial<Match> = {}): Match => ({
  id: '00000000-0000-4000-8000-000000000001',
  startedAt: '2026-12-22T20:00:00.000Z',
  format: 'pauper',
  opponentArchetypeId: 'pauper-affinity',
  games: [
    { number: 1, onThePlay: true, result: 'loss', opponentCardsSeen: ['Thoughtcast'] },
    {
      number: 2,
      onThePlay: false,
      result: 'win',
      opponentCardsSeen: [],
      sideboardPlan: { in: [{ name: 'Gorilla Shaman', count: 2 }], out: [{ name: 'Lava Spike', count: 2 }] },
    },
  ],
  result: 'win',
  endstepMatchId: ENDSTEP_ID,
  endstepHistoryId: 'h-42',
  opponentKey: KEY,
  rating: { rating: 1532.5, rank: 88, provisional: false },
  ...over,
});

const leaks = (value: unknown) => {
  const text = JSON.stringify(value);
  return [ENDSTEP_ID, 'h-42', KEY, '1532.5', '"rank"', 'provisional'].filter((s) => text.includes(s));
};

describe('device-only match fields', () => {
  it('are schema-valid, and the schema refuses a fingerprint or id of the wrong shape', () => {
    expect(MatchSchema.parse(local())).toEqual(local());
    for (const bad of [{ opponentKey: 'player-name' }, { endstepMatchId: 'x' }, { rating: { rating: -1 } }])
      expect(MatchSchema.safeParse(local(bad as Partial<Match>)).success).toBe(false);
  });

  it('never go to the account sync, and come back from it as this device had them', () => {
    const shared = withoutDeviceOnly(local());
    expect(leaks(shared)).toEqual([]);
    for (const field of DEVICE_ONLY_MATCH_FIELDS) expect(shared).not.toHaveProperty(field);
    // Another device edited the note: its copy comes back without (or with forged) device fields.
    const back = keepDeviceOnly(
      { ...withoutDeviceOnly(local()), note: 'edited', opponentKey: 'ZZZZZZZZZZZZZZZZZZZZZZ' },
      local(),
    );
    expect(back).toMatchObject({ note: 'edited', opponentKey: KEY, endstepMatchId: ENDSTEP_ID });
    expect(
      keepDeviceOnly({ ...local(), opponentKey: 'ZZZZZZZZZZZZZZZZZZZZZZ' }, undefined),
    ).not.toHaveProperty('opponentKey');
  });

  it('never in the anonymous telemetry', () => {
    const events = telemetryEventsFor(local(), { archetypeId: 'pauper-kuldotha-red' }, undefined);
    expect(events.length).toBeGreaterThan(0);
    expect(leaks(events)).toEqual([]);
  });

  it('backups keep the ids and the rating, never the fingerprint (meaningless without this device)', () => {
    expect(forBackup(local())).not.toHaveProperty('opponentKey');
    const backup = createBackup([local()], [], new Date('2026-12-22T22:00:00.000Z'));
    expect(JSON.stringify(backup)).not.toContain(KEY);
    expect(backup.matches[0]).toMatchObject({ endstepMatchId: ENDSTEP_ID, rating: { rating: 1532.5 } });
  });
});

describe('one record per client match (two tabs, ADR-0063)', () => {
  const watched = local({
    id: '00000000-0000-4000-8000-000000000002',
    games: [{ number: 1, onThePlay: true, result: 'loss', opponentCardsSeen: ['Thoughtcast'] }],
    opponentKey: undefined as never,
  });

  it('keeps the fuller record (the sideboarding only the playing tab saw) under the stored id', () => {
    const { opponentKey: _k, ...stored } = watched;
    const kept = fullerMatch({ ...stored, note: 'tilted' }, local());
    expect(kept.id).toBe(watched.id);
    expect(kept.games).toHaveLength(2);
    expect(kept).toMatchObject({ note: 'tilted', opponentKey: KEY });
    expect(fullerMatch(local(), stored)).toEqual(local()); // the fuller one already stored: unchanged
  });

  it('collapses a second save of the same client match; never across ids, never far apart', () => {
    const { opponentKey: _k, ...stored } = watched;
    expect(collapseTwin([stored], local()).id).toBe(stored.id);
    expect(collapseTwin([stored], local({ endstepMatchId: '99999999-2222-4333-8444-555555555555' })).id).toBe(
      local().id,
    );
    expect(collapseTwin([{ ...stored, startedAt: '2026-12-23T08:00:00.000Z' }], local()).id).toBe(local().id);
    const { endstepMatchId: _id, ...noId } = local();
    expect(collapseTwin([stored], noId)).toEqual(noId);
  });
});
