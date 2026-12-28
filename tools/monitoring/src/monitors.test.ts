import { describe, expect, it } from 'vitest';
import { desiredMonitors, type HttpMonitor } from './monitors.ts';

const urls = { siteUrl: 'https://site.example', apiBaseUrl: 'https://ref.db.example/functions/v1/' };
const monitors = desiredMonitors(urls);
const byName = (name: string) => monitors.find((m) => m.name === name);

describe('declared TapLens monitors', () => {
  it('renders every target from configuration (no domain in code), names unique', () => {
    expect(new Set(monitors.map((m) => m.name)).size).toBe(monitors.length);
    for (const m of monitors) {
      if (m.type === 'CRON') continue;
      expect(
        m.target.startsWith('https://site.example') ||
          m.target.startsWith('https://www.site.example') ||
          m.target.startsWith('https://ref.db.example/functions/v1/'),
        m.name,
      ).toBe(true);
      expect(m.target).not.toContain('//functions');
    }
    expect(byName('taplens prod · landing (site.example)')?.type).toBe('HTTP');
    expect((byName('taplens prod · www redirect') as HttpMonitor).target).toBe('https://www.site.example/');
  });

  it('probes bug-report-ingest with a POST: a GET is redirected to /support since ADR-0044 (incident 2026-12-18)', () => {
    const m = byName('taplens prod · edge fn bug-report-ingest') as HttpMonitor;
    expect(m).toMatchObject({ httpMethod: 'POST', expectedStatusCodes: [403], maintenance: 'backend' });
    expect(m.bodyAssertions).toEqual([{ operator: 'contains', value: 'origin_not_allowed' }]);
  });

  it('covers every Edge Function, each in the backend maintenance window', () => {
    const edge = monitors.filter(
      (m): m is HttpMonitor => m.type === 'HTTP' && m.target.includes('/functions/v1/'),
    );
    expect(edge.map((m) => m.target.split('/').at(-1)).sort()).toEqual([
      'admin-api',
      'bug-report-ingest',
      'metrics',
      'telemetry-ingest',
      'updates',
    ]);
    expect(edge.every((m) => m.maintenance === 'backend')).toBe(true);
    expect(byName('taplens prod · edge fn updates')).toMatchObject({
      httpMethod: 'GET',
      expectedStatusCodes: [405],
    });
  });

  it('probes metrics without a token: its own 401 proves it is on and configured (404 = switched off)', () => {
    expect(byName('taplens prod · edge fn metrics (bearer gate)')).toMatchObject({
      target: 'https://ref.db.example/functions/v1/metrics',
      httpMethod: 'GET',
      expectedStatusCodes: [401],
      bodyAssertions: [],
      maintenance: 'backend',
    });
  });

  it('declares a daily heartbeat for the backup and the retention watchdog, each with its secret', () => {
    const cron = monitors.filter((m) => m.type === 'CRON');
    expect(cron.map((m) => m.type === 'CRON' && m.heartbeatSecret).sort()).toEqual([
      'PULSE_BACKUP_HEARTBEAT_URL',
      'PULSE_RETENTION_HEARTBEAT_URL',
    ]);
    for (const m of cron) expect(m).toMatchObject({ intervalSeconds: 86_400, gracePeriodSeconds: 7200 });
  });
});
