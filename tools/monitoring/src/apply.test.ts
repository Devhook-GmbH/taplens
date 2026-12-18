import { describe, expect, it, vi } from 'vitest';
import { runPlan } from './apply.ts';
import type { CronMonitor, SslMonitor } from './monitors.ts';
import type { Plan } from './plan.ts';
import type { PulseClient } from './pulse-client.ts';

const ssl: SslMonitor = {
  type: 'SSL',
  name: 'tls',
  target: 'https://s.example',
  intervalSeconds: 3600,
  timeoutMs: 5000,
  tags: [],
};
const cron: CronMonitor = {
  type: 'CRON',
  name: 'backup',
  intervalSeconds: 86_400,
  gracePeriodSeconds: 7200,
  tags: [],
  heartbeatSecret: 'PULSE_BACKUP_HEARTBEAT_URL',
};
const plan: Plan = {
  actions: [
    { kind: 'update', id: 'u1', spec: ssl, paused: false },
    { kind: 'create', spec: cron, paused: true },
  ],
  unmanaged: [{ id: 'x', name: 'old', type: 'HTTP', paused: false }],
  conflicts: [],
};
const INGEST = 'https://pulse.example/api/v1/monitors/cron/super-secret-token';

const fakeClient = () => {
  const callTool = vi.fn<PulseClient['callTool']>(async (name) =>
    name === 'create_monitor'
      ? { created: true, monitor: { id: 'new1' }, heartbeatUrl: INGEST }
      : { ok: true },
  );
  return { callTool };
};

describe('runPlan', () => {
  it('plan mode calls no write tool and says what would change', async () => {
    const client = fakeClient();
    const report = await runPlan(plan, client, false);
    expect(client.callTool).not.toHaveBeenCalled();
    expect(report.lines).toEqual([
      'would update SSL "tls"',
      'would create CRON "backup" (paused until ENABLE_DB_BACKUP=true)',
      'unmanaged (left as is) HTTP "old": declare it or remove it by hand',
    ]);
    expect([...report.idsByName]).toEqual([['tls', 'u1']]);
  });

  it('apply mode updates, creates, pauses a dormant heartbeat and never logs its ingest URL', async () => {
    const client = fakeClient();
    const report = await runPlan(plan, client, true);
    expect(
      client.callTool.mock.calls.map(([name, args]) => [name, args.monitorId ?? args.name, args.paused]),
    ).toEqual([
      ['update_monitor', 'u1', false],
      ['create_monitor', 'backup', undefined],
      ['update_monitor', 'new1', true],
    ]);
    expect(report.lines.join('\n')).not.toContain('super-secret-token');
    expect(report.lines).toContain(
      '  → its ingest URL is a credential and is not logged: reveal it in Pulse (or get_monitor_ingest_url) and run gh secret set PULSE_BACKUP_HEARTBEAT_URL',
    );
    expect(report.idsByName.get('backup')).toBe('new1');
  });

  it('does not pause a created monitor that should run, and stops on a failed write', async () => {
    const client = fakeClient();
    await runPlan(
      { actions: [{ kind: 'create', spec: ssl, paused: false }], unmanaged: [], conflicts: [] },
      client,
      true,
    );
    expect(client.callTool.mock.calls.map(([name]) => name)).toEqual(['create_monitor']);
    const failing = { callTool: vi.fn(async () => Promise.reject(new Error('update_monitor: HTTP 403'))) };
    await expect(runPlan(plan, failing, true)).rejects.toThrow('HTTP 403');
  });
});
