import { describe, expect, it } from 'vitest';
import type { CronMonitor, HttpMonitor, SslMonitor } from './monitors.ts';
import {
  createArgs,
  desiredPaused,
  idempotencyKey,
  maintenanceDrift,
  planReconcile,
  updateArgs,
} from './plan.ts';

const http: HttpMonitor = {
  type: 'HTTP',
  name: 'api',
  target: 'https://api.example/x',
  httpMethod: 'POST',
  expectedStatusCodes: [403],
  bodyAssertions: [{ operator: 'contains', value: 'nope' }],
  intervalSeconds: 300,
  timeoutMs: 10_000,
  tags: ['t'],
  maintenance: 'backend',
};
const ssl: SslMonitor = {
  type: 'SSL',
  name: 'tls',
  target: 'https://site.example',
  intervalSeconds: 3600,
  timeoutMs: 5000,
  tags: [],
};
const cron: CronMonitor = {
  type: 'CRON',
  name: 'nightly · backup',
  intervalSeconds: 86_400,
  gracePeriodSeconds: 7200,
  tags: ['heartbeat'],
  heartbeatSecret: 'HB_URL',
};
const on = { heartbeatsActive: true };
const off = { heartbeatsActive: false };

describe('planReconcile', () => {
  it('updates monitors found by name, creates the missing ones, reports undeclared ones', () => {
    const plan = planReconcile(
      [http, ssl],
      [
        { id: 'a', name: 'api', type: 'HTTP', paused: false },
        { id: 'z', name: 'hand-made', type: 'HTTP', paused: false },
      ],
      on,
    );
    expect(plan.actions).toEqual([
      { kind: 'update', id: 'a', spec: http, paused: false },
      { kind: 'create', spec: ssl, paused: false },
    ]);
    expect(plan.unmanaged.map((m) => m.name)).toEqual(['hand-made']);
    expect(plan.conflicts).toEqual([]);
  });

  it('keeps heartbeats paused until their job is switched on, and resumes them after', () => {
    expect(desiredPaused(cron, off)).toBe(true);
    expect(desiredPaused(cron, on)).toBe(false);
    expect(desiredPaused(http, off)).toBe(false);
    const existing = [{ id: 'c', name: cron.name, type: 'CRON', paused: true }];
    expect(planReconcile([cron], existing, on).actions).toEqual([
      { kind: 'update', id: 'c', spec: cron, paused: false },
    ]);
    expect(planReconcile([cron], [], off).actions).toEqual([{ kind: 'create', spec: cron, paused: true }]);
  });

  it('refuses duplicates in Pulse, duplicate declarations and type changes', () => {
    const plan = planReconcile(
      [http, http, ssl],
      [
        { id: 'a', name: 'api', type: 'HTTP', paused: false },
        { id: 'b', name: 'api', type: 'HTTP', paused: false },
        { id: 's', name: 'tls', type: 'HTTP', paused: false },
      ],
      on,
    );
    expect(plan.actions).toEqual([]);
    expect(plan.conflicts).toEqual([
      '"api" exists 2 times in Pulse: keep one',
      '"api" is declared twice',
      '"tls" is HTTP in Pulse but declared SSL: recreate it by hand',
    ]);
  });
});

describe('tool arguments', () => {
  it('sends only the fields of each monitor type, in project taplens', () => {
    expect(createArgs(http)).toEqual({
      type: 'HTTP',
      name: 'api',
      project: 'taplens',
      tags: ['t'],
      intervalSeconds: 300,
      target: 'https://api.example/x',
      httpMethod: 'POST',
      expectedStatusCodes: [403],
      bodyAssertions: [{ operator: 'contains', value: 'nope' }],
      timeoutMs: 10_000,
      idempotencyKey: 'taplens:http:api',
    });
    expect(updateArgs('s', ssl, false)).toEqual({
      monitorId: 's',
      name: 'tls',
      project: 'taplens',
      tags: [],
      intervalSeconds: 3600,
      target: 'https://site.example',
      timeoutMs: 5000,
      paused: false,
    });
    expect(updateArgs('c', cron, true)).toEqual({
      monitorId: 'c',
      name: 'nightly · backup',
      project: 'taplens',
      tags: ['heartbeat'],
      intervalSeconds: 86_400,
      gracePeriodSeconds: 7200,
      paused: true,
    });
  });

  it('derives retry-safe idempotency keys Pulse accepts', () => {
    for (const spec of [http, ssl, cron]) expect(idempotencyKey(spec)).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
    expect(idempotencyKey(cron)).toBe('taplens:cron:nightly-backup');
  });
});

describe('maintenanceDrift', () => {
  const web: HttpMonitor = { ...http, name: 'landing', maintenance: 'web' };
  const ids = new Map([
    ['api', 'id-api'],
    ['landing', 'id-web'],
  ]);

  it('is silent when the variables list exactly the declared groups (order and separators free)', () => {
    expect(maintenanceDrift([http, web, ssl], ids, { web: 'id-web', backend: ' id-api ' })).toEqual([]);
  });

  it('prints the exact command when a group drifted or a variable is unset', () => {
    expect(maintenanceDrift([http, web], ids, { web: undefined, backend: 'id-api,id-old' })).toEqual([
      'PULSE_WEB_MONITOR_IDS differs from the declared web monitors: gh variable set PULSE_WEB_MONITOR_IDS --body "id-web"',
      'PULSE_BACKEND_MONITOR_IDS differs from the declared backend monitors: gh variable set PULSE_BACKEND_MONITOR_IDS --body "id-api"',
    ]);
  });
});
