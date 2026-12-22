import { describe, expect, it } from 'vitest';
import { telemetryEventsFor } from '../domain/telemetry-events.ts';
import type { Match } from '../schemas/match.ts';
import { OTHER_ARCHETYPE_ID } from '../schemas/other-archetype.ts';
import { SideboardTelemetryEventSchema } from '../schemas/telemetry.ts';

const match: Match = {
  id: '00000000-0000-4000-8000-000000000001',
  startedAt: '2026-12-13T21:00:00.000Z',
  format: 'pauper',
  deckId: '00000000-0000-4000-8000-000000000002',
  opponentArchetypeId: 'pauper-affinity',
  games: [
    { number: 1, onThePlay: true, result: 'loss', opponentCardsSeen: ['Thoughtcast'] },
    { number: 2, onThePlay: true, result: 'win', opponentCardsSeen: [] },
    { number: 3, onThePlay: false, opponentCardsSeen: [] },
  ],
  result: 'loss',
};
const guide = {
  plan: { in: [{ name: 'Gorilla Shaman', count: 2 }], out: [{ name: 'Lava Spike', count: 2 }] },
};

describe('telemetryEventsFor (opt-in, anonymous)', () => {
  it('emits one contract-valid event per decided game from game 2, with the player’s plan', () => {
    const events = telemetryEventsFor(match, { archetypeId: 'pauper-kuldotha-red' }, guide);
    expect(events).toEqual([
      {
        schemaVersion: 1,
        isoWeek: '2026-W50',
        format: 'pauper',
        playerArchetypeId: 'pauper-kuldotha-red',
        opponentArchetypeId: 'pauper-affinity',
        gameNumber: 2,
        onThePlay: true,
        sideIn: [{ name: 'Gorilla Shaman', count: 2 }],
        sideOut: [{ name: 'Lava Spike', count: 2 }],
        result: 'win',
      },
    ]);
    for (const e of events) expect(SideboardTelemetryEventSchema.parse(e)).toEqual(e);
    // Nothing that could identify the match or the player travels.
    expect(JSON.stringify(events)).not.toMatch(/00000000|Thoughtcast|2026-12-13/);
  });

  it('sends nothing without both archetypes; empty plan without a guide', () => {
    expect(telemetryEventsFor(match, undefined, guide)).toEqual([]);
    expect(telemetryEventsFor(match, {}, guide)).toEqual([]);
    const { opponentArchetypeId: _, ...unconfirmed } = match;
    expect(telemetryEventsFor(unconfirmed, { archetypeId: 'x' }, guide)).toEqual([]);
    // "Other" (off-meta, ADR-0033) is no archetype: never sent.
    expect(
      telemetryEventsFor({ ...match, opponentArchetypeId: OTHER_ARCHETYPE_ID }, { archetypeId: 'x' }, guide),
    ).toEqual([]);
    expect(telemetryEventsFor(match, { archetypeId: 'pauper-kuldotha-red' }, undefined)[0]).toMatchObject({
      sideIn: [],
      sideOut: [],
    });
  });

  it('sends nothing about a practice match against a bot (ADR-0060)', () => {
    expect(
      telemetryEventsFor({ ...match, vsBot: true }, { archetypeId: 'pauper-kuldotha-red' }, guide),
    ).toEqual([]);
  });
});
