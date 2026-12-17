import { describe, expect, it } from 'vitest';
import { sanitizeBugReportSubmission, toBugReport } from '../domain/bug-report.ts';
import { BugReportReceiptSchema, BugReportSchema, BugReportSubmissionSchema } from '../schemas/bug-report.ts';

const snapshot = {
  extensionVersion: '0.1.0',
  browser: 'chrome',
  browserMajorVersion: 131,
  contractVersion: '2026.12.08',
  overlayCollapsed: false,
  matchesStored: 3,
  events: [
    {
      ts: '2026-12-08T10:00:00.000Z',
      level: 'warn',
      code: 'storage.corrupt-row',
      message: 'row skipped for mario@example.com via https://endstep.cc/g/1?token=abc',
    },
  ],
} as const;

const row = {
  id: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
  created_at: '2026-12-08 10:00:00.123456+00',
  status: 'open',
  resolved_at: null,
  description: 'Overlay froze',
  snapshot,
};

describe('bug report submission contract', () => {
  it('accepts an allow-listed snapshot with an optional description', () => {
    expect(BugReportSubmissionSchema.safeParse({ snapshot }).success).toBe(true);
    expect(BugReportSubmissionSchema.safeParse({ snapshot, description: 'x' }).success).toBe(true);
  });

  it.each(['userId', 'email', 'ip', 'url', 'username'])('rejects identifying top-level field "%s"', (key) => {
    expect(BugReportSubmissionSchema.safeParse({ snapshot, [key]: 'x' }).success).toBe(false);
  });

  it('names Firefox instead of "other", and still rejects browsers outside the list', () => {
    const firefox = { ...snapshot, browser: 'firefox', browserMajorVersion: 140 };
    expect(BugReportSubmissionSchema.safeParse({ snapshot: firefox }).success).toBe(true);
    expect(BugReportSubmissionSchema.safeParse({ snapshot: { ...snapshot, browser: 'other' } }).success).toBe(
      true,
    );
    expect(
      BugReportSubmissionSchema.safeParse({ snapshot: { ...snapshot, browser: 'Firefox/140' } }).success,
    ).toBe(false);
  });

  it('reads the ingest receipt: a UUID reference, extra fields tolerated', () => {
    expect(BugReportReceiptSchema.parse({ accepted: true, id: row.id })).toEqual({ id: row.id });
    expect(BugReportReceiptSchema.safeParse({ accepted: true }).success).toBe(false);
    expect(BugReportReceiptSchema.safeParse({ id: 'not-a-uuid' }).success).toBe(false);
  });

  it('rejects extra keys inside the snapshot and oversized descriptions', () => {
    expect(BugReportSubmissionSchema.safeParse({ snapshot: { ...snapshot, url: 'x' } }).success).toBe(false);
    expect(BugReportSubmissionSchema.safeParse({ snapshot, description: 'x'.repeat(1_001) }).success).toBe(
      false,
    );
  });
});

describe('sanitizeBugReportSubmission', () => {
  it('redacts PII from the description and from diagnostic messages', () => {
    const out = sanitizeBugReportSubmission({
      snapshot,
      description: 'I am @mario_r, write me at mario@example.com from 10.0.0.1',
    });
    expect(out?.description).toBe('I am [user], write me at [email] from [ip]');
    expect(out?.snapshot.events[0]?.message).toBe('row skipped for [email] via https://endstep.cc/g/1');
  });

  it('drops empty descriptions and rejects payloads outside the contract', () => {
    expect(sanitizeBugReportSubmission({ snapshot, description: '   ' })).toEqual({
      snapshot: expect.objectContaining({ matchesStored: 3 }),
    });
    expect(sanitizeBugReportSubmission({ snapshot, extra: true })).toBeNull();
    expect(sanitizeBugReportSubmission('nope')).toBeNull();
  });
});

describe('toBugReport (validate on read)', () => {
  it('maps a database row to the admin view with canonical ISO timestamps', () => {
    const report = toBugReport(row);
    expect(report).toEqual({
      id: row.id,
      createdAt: '2026-12-08T10:00:00.123Z',
      status: 'open',
      resolvedAt: null,
      description: 'Overlay froze',
      snapshot,
    });
    expect(BugReportSchema.safeParse(report).success).toBe(true);
  });

  it('keeps a report whose snapshot no longer fits the schema, with snapshot null', () => {
    expect(toBugReport({ ...row, snapshot: { legacy: true } })?.snapshot).toBeNull();
  });

  it('maps resolution timestamps', () => {
    const resolved = toBugReport({ ...row, status: 'resolved', resolved_at: '2026-12-09T08:00:00Z' });
    expect(resolved).toMatchObject({ status: 'resolved', resolvedAt: '2026-12-09T08:00:00.000Z' });
  });

  it.each([
    ['a non-object', 42],
    ['an unknown status', { ...row, status: 'wontfix' }],
    ['an invalid id', { ...row, id: 'x' }],
    ['an unparsable creation date', { ...row, created_at: 'yesterday' }],
    ['an unparsable resolution date', { ...row, resolved_at: 'soon' }],
  ])('returns null for %s', (_name, input) => {
    expect(toBugReport(input)).toBeNull();
  });
});
