import { describe, expect, it, vi } from 'vitest';
import { TapLensDatabase } from '../db/database';
import { buildSnapshot, DiagnosticLogger, detectBrowser } from './logger';

const newDb = () => new TapLensDatabase(`test-${crypto.randomUUID()}`);

describe('DiagnosticLogger', () => {
  it('redacts messages before persisting and keeps a bounded ring buffer', async () => {
    const logger = new DiagnosticLogger(newDb());
    expect(await logger.log('warn', 'detector.selector-miss', 'user a@b.co at 10.0.0.1')).toBe(true);
    for (let i = 0; i < 105; i++) await logger.log('info', 'test.event', `n=${i}`);

    const events = await logger.recent();
    expect(events).toHaveLength(100);
    expect(events[0]?.message).toBe('n=104');
    expect(JSON.stringify(events)).not.toContain('a@b.co');
  });

  it('never throws when storage is full, and frees space for later events', async () => {
    const db = newDb();
    const logger = new DiagnosticLogger(db);
    for (let i = 0; i < 10; i++) await logger.log('info', 'test.event', `n=${i}`);
    vi.spyOn(db, 'transaction').mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'));

    await expect(logger.log('error', 'test.event', 'lost')).resolves.toBe(false);
    expect((await logger.recent()).length).toBe(0); // older half (≤ 50) dropped
  });

  it('never throws on other storage errors', async () => {
    const db = newDb();
    vi.spyOn(db, 'transaction').mockRejectedValueOnce(new Error('closed'));
    await expect(new DiagnosticLogger(db).log('info', 'test.event', 'x')).resolves.toBe(false);
  });

  it('returns an empty list when the log cannot be read', async () => {
    const db = newDb();
    vi.spyOn(db.diagnostics, 'orderBy').mockImplementationOnce(() => {
      throw new Error('broken');
    });
    expect(await new DiagnosticLogger(db).recent()).toEqual([]);
  });
});

describe('detectBrowser', () => {
  const chrome =
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
  it.each([
    [chrome, false, { family: 'chrome', major: 142 }],
    [`${chrome} Edg/142.0.0.0`, false, { family: 'edge', major: 142 }],
    [`${chrome} OPR/120.0.0.0`, false, { family: 'opera', major: 120 }],
    [chrome, true, { family: 'brave', major: 142 }],
    // Regression: Firefox was reported as "other" (cross-browser audit 2026-12-17).
    [
      'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
      false,
      { family: 'firefox', major: 140 },
    ],
    [
      'Mozilla/5.0 (Android 15; Mobile; rv:142.0) Gecko/142.0 Firefox/142.0',
      false,
      { family: 'firefox', major: 142 },
    ],
    ['Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15', false, { family: 'other' }],
    ['Mozilla/5.0 Edg/', false, { family: 'edge' }],
  ])('%s (brave=%s)', (ua, brave, expected) => {
    expect(detectBrowser(ua, brave)).toEqual(expected);
  });
});

describe('buildSnapshot', () => {
  const base = {
    extensionVersion: '0.1.0',
    userAgent: 'Mozilla/5.0 Chrome/142.0.0.0',
    isBrave: false,
    contractVersion: '2026.12.08',
    overlayCollapsed: false,
    matchesStored: 0,
    events: [],
  };

  it('produces an allow-listed snapshot', () => {
    const snapshot = buildSnapshot(base);
    expect(Object.keys(snapshot).sort()).toEqual(
      [
        'browser',
        'browserMajorVersion',
        'contractVersion',
        'events',
        'extensionVersion',
        'matchesStored',
        'overlayCollapsed',
      ].sort(),
    );
  });

  it('drops malformed legacy events instead of failing the whole report', () => {
    const snapshot = buildSnapshot({
      ...base,
      events: [
        { ts: '2026-12-08T10:00:00.000Z', level: 'warn', code: 'Bad Code!', message: 'x' },
        { ts: '2026-12-08T10:00:00.000Z', level: 'info', code: 'ok.event', message: 'y' },
      ],
    });
    expect(snapshot.events.map((e) => e.code)).toEqual(['ok.event']);
  });
});
