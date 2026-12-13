import { describe, expect, it, vi } from 'vitest';
import {
  type AdminIdentity,
  type AdminPorts,
  handleAdminRequest,
  isAuthorizedAdmin,
  parseAdminEmails,
} from '../domain/admin.ts';
import { AdminOverviewSchema, AdminRequestSchema, BugReportListSchema } from '../schemas/admin.ts';

const admin: AdminIdentity = { email: 'Ops@Example.com', emailConfirmed: true, role: 'admin' };
const allowList = parseAdminEmails('ops@example.com, other@example.com');

const overview = {
  generatedAt: '2026-12-08T10:00:00.000Z',
  accounts: { total: 200, active7d: 40, active30d: 90 },
  matches: { telemetryGames: 1_234, syncedMatches: 321 },
  archetypes: [{ archetypeId: 'tron', games: 300, wins: 140 }],
  sideboardWeeks: [{ isoWeek: '2026-W49', events: 99 }],
  topSideInCards: [{ name: 'Path to Exile', copies: 12 }],
  bugReports: { open: 2, resolved: 5 },
};

const reportRow = {
  id: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
  created_at: '2026-12-08T10:00:00Z',
  status: 'open',
  resolved_at: null,
  description: null,
  snapshot: {
    extensionVersion: '0.1.0',
    browser: 'chrome',
    contractVersion: '2026.12.08',
    overlayCollapsed: false,
    matchesStored: 0,
    events: [],
  },
};

const ports = (overrides: Partial<AdminPorts> = {}): AdminPorts => ({
  overview: vi.fn(async () => overview),
  listBugReports: vi.fn(async () => [reportRow, { broken: true }]),
  setBugReportStatus: vi.fn(async (_id, status) => ({
    ...reportRow,
    status,
    resolved_at: status === 'resolved' ? '2026-12-09T10:00:00Z' : null,
  })),
  ...overrides,
});

const call = (body: unknown, p = ports(), identity: AdminIdentity | null = admin) =>
  handleAdminRequest({ identity, allowList, body, ports: p });

describe('parseAdminEmails', () => {
  it('normalises, splits on commas/whitespace and ignores invalid entries', () => {
    expect([...parseAdminEmails(' A@x.io,b@x.io;\nnot-an-email  c@x.io ')]).toEqual([
      'a@x.io',
      'b@x.io',
      'c@x.io',
    ]);
  });

  it('fails closed on a missing or empty value', () => {
    expect(parseAdminEmails(undefined).size).toBe(0);
    expect(parseAdminEmails('').size).toBe(0);
  });
});

describe('isAuthorizedAdmin', () => {
  it('requires the allow-list, a confirmed e-mail and the admin role together', () => {
    expect(isAuthorizedAdmin(admin, allowList)).toBe(true);
    expect(isAuthorizedAdmin({ ...admin, email: 'intruder@example.com' }, allowList)).toBe(false);
    expect(isAuthorizedAdmin({ ...admin, emailConfirmed: false }, allowList)).toBe(false);
    expect(isAuthorizedAdmin({ ...admin, role: 'authenticated' }, allowList)).toBe(false);
    expect(isAuthorizedAdmin({ ...admin, email: null }, allowList)).toBe(false);
    expect(isAuthorizedAdmin(admin, parseAdminEmails(''))).toBe(false);
  });
});

describe('AdminRequestSchema', () => {
  it('applies defaults and bounds', () => {
    expect(AdminRequestSchema.parse({ action: 'bug-reports.list' })).toEqual({
      action: 'bug-reports.list',
      status: 'open',
      limit: 50,
    });
    expect(AdminRequestSchema.safeParse({ action: 'bug-reports.list', limit: 101 }).success).toBe(false);
    expect(AdminRequestSchema.safeParse({ action: 'overview', sql: 'drop table' }).success).toBe(false);
    expect(
      AdminRequestSchema.safeParse({ action: 'bug-reports.set-status', id: 'x', status: 'open' }).success,
    ).toBe(false);
  });
});

describe('handleAdminRequest', () => {
  it('rejects anonymous callers before touching data', async () => {
    const p = ports();
    expect(await call({ action: 'overview' }, p, null)).toEqual({
      status: 401,
      body: { error: 'unauthenticated' },
    });
    expect(p.overview).not.toHaveBeenCalled();
  });

  it('rejects non-admins before validating input or touching data', async () => {
    const p = ports();
    const result = await call({ action: 'nonsense' }, p, { ...admin, role: null });
    expect(result).toEqual({ status: 403, body: { error: 'forbidden' } });
    expect(p.overview).not.toHaveBeenCalled();
  });

  it('rejects malformed requests', async () => {
    expect(await call({ action: 'nonsense' })).toEqual({ status: 400, body: { error: 'invalid-request' } });
  });

  it('returns the validated overview as is', async () => {
    const result = await call({ action: 'overview' });
    expect(result).toEqual({ status: 200, body: overview });
    expect(AdminOverviewSchema.parse(result.body)).toEqual(overview);
  });

  it('rejects an overview that still reports paid plans (TapLens is free: no plans in the contract)', async () => {
    const legacy = { ...overview, plans: { free: 1, proMonthly: 0, proLifetime: 0, activePro: 0 } };
    expect(await call({ action: 'overview' }, ports({ overview: async () => legacy }))).toEqual({
      status: 500,
      body: { error: 'internal' },
    });
  });

  it('refuses to forward an overview that does not match the contract', async () => {
    const result = await call(
      { action: 'overview' },
      ports({ overview: async () => ({ ...overview, emails: [] }) }),
    );
    expect(result).toEqual({ status: 500, body: { error: 'internal' } });
  });

  it('lists bug reports, counting unreadable rows as skipped', async () => {
    const p = ports();
    const result = await call({ action: 'bug-reports.list', status: 'all', limit: 10 }, p);
    expect(p.listBugReports).toHaveBeenCalledWith({ status: 'all', limit: 10 });
    expect(BugReportListSchema.parse(result.body)).toMatchObject({
      skipped: 1,
      reports: [{ id: reportRow.id }],
    });
  });

  it('updates the status of a report', async () => {
    const result = await call({ action: 'bug-reports.set-status', id: reportRow.id, status: 'resolved' });
    expect(result).toMatchObject({ status: 200, body: { report: { status: 'resolved' } } });
  });

  it('returns 404 for unknown reports and 500 for unreadable updates', async () => {
    const body = { action: 'bug-reports.set-status', id: reportRow.id, status: 'open' };
    expect(await call(body, ports({ setBugReportStatus: async () => null }))).toEqual({
      status: 404,
      body: { error: 'not-found' },
    });
    expect(await call(body, ports({ setBugReportStatus: async () => ({ id: 'x' }) }))).toEqual({
      status: 500,
      body: { error: 'internal' },
    });
  });

  it('never leaks database errors', async () => {
    const result = await call(
      { action: 'overview' },
      ports({ overview: () => Promise.reject(new Error('permission denied for table users')) }),
    );
    expect(result).toEqual({ status: 500, body: { error: 'internal' } });
  });
});
