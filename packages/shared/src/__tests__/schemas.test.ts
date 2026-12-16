import { describe, expect, it } from 'vitest';
import { deckSize } from '../schemas/deck.ts';
import { DiagnosticSnapshotSchema } from '../schemas/diagnostics.ts';
import { MAX_MATCH_NOTE_LENGTH, MatchSchema } from '../schemas/match.ts';
import { SideboardTelemetryEventSchema, toIsoWeek } from '../schemas/telemetry.ts';

const validEvent = {
  schemaVersion: 1,
  isoWeek: '2026-W49',
  format: 'modern',
  playerArchetypeId: 'burn',
  opponentArchetypeId: 'tron',
  gameNumber: 2,
  onThePlay: false,
  sideIn: [{ name: 'Path to Exile', count: 2 }],
  sideOut: [{ name: 'Lava Spike', count: 2 }],
  result: 'win',
} as const;

describe('telemetry privacy contract', () => {
  it('accepts an anonymous event', () => {
    expect(SideboardTelemetryEventSchema.parse(validEvent)).toEqual(validEvent);
  });

  it.each(['userId', 'username', 'ip', 'opponentName', 'timestamp'])(
    'rejects identifying field "%s"',
    (key) => {
      expect(SideboardTelemetryEventSchema.safeParse({ ...validEvent, [key]: 'x' }).success).toBe(false);
    },
  );

  it('computes ISO weeks, including year boundaries', () => {
    expect(toIsoWeek(new Date('2026-12-08T12:00:00Z'))).toBe('2026-W50');
    expect(toIsoWeek(new Date('2027-01-01T12:00:00Z'))).toBe('2026-W53');
    expect(toIsoWeek(new Date('2024-12-30T12:00:00Z'))).toBe('2025-W01');
  });
});

describe('diagnostic snapshot', () => {
  it('rejects unknown keys (allow-list by construction)', () => {
    const snapshot = {
      extensionVersion: '0.1.0',
      browser: 'chrome',
      contractVersion: '2026.12.08',
      overlayCollapsed: true,
      matchesStored: 3,
      events: [],
    };
    expect(DiagnosticSnapshotSchema.safeParse(snapshot).success).toBe(true);
    expect(DiagnosticSnapshotSchema.safeParse({ ...snapshot, url: 'https://x' }).success).toBe(false);
  });
});

describe('deckSize', () => {
  it('sums card counts', () => {
    expect(deckSize([{ count: 4 }, { count: 56 }])).toBe(60);
  });
});

describe('match note', () => {
  const stored = {
    id: '4b5c8a2e-1f3d-4c6e-9a7b-2d8e0f1a3b5c',
    startedAt: '2026-12-08T10:00:00.000Z',
    format: 'modern',
    games: [],
  };

  it('is optional: matches stored before notes existed stay valid', () => {
    expect(MatchSchema.safeParse(stored).success).toBe(true);
    expect(MatchSchema.safeParse({ ...stored, note: 'Kept a 1-lander, punished' }).success).toBe(true);
  });

  it('is a short, non-empty text', () => {
    expect(MatchSchema.safeParse({ ...stored, note: '' }).success).toBe(false);
    expect(MatchSchema.safeParse({ ...stored, note: 'x'.repeat(MAX_MATCH_NOTE_LENGTH + 1) }).success).toBe(
      false,
    );
    expect(MatchSchema.safeParse({ ...stored, note: 42 }).success).toBe(false);
  });
});
