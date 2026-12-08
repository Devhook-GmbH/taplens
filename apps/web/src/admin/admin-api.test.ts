import { describe, expect, it, vi } from 'vitest';
import { HttpAdminApi } from './admin-api';
import { fixtureOverview, fixtureReport } from './fixtures';

const api = (fetchImpl: typeof fetch, token: string | null = 'jwt') =>
  new HttpAdminApi({
    supabaseUrl: 'https://db.example.test',
    publishableKey: 'sb_publishable_test',
    accessToken: async () => token,
    fetch: fetchImpl,
    timeoutMs: 20,
  });

const ok = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));

describe('HttpAdminApi', () => {
  it('calls the admin-api function with the bearer token and validates the overview', async () => {
    const fetchMock = ok(fixtureOverview);
    const result = await api(fetchMock).overview();
    expect(result).toEqual({ ok: true, data: fixtureOverview });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://db.example.test/functions/v1/admin-api');
    expect(init.headers).toMatchObject({ authorization: 'Bearer jwt', apikey: 'sb_publishable_test' });
    expect(init).toMatchObject({ credentials: 'omit', cache: 'no-store' });
    expect(JSON.parse(String(init.body))).toEqual({ action: 'overview' });
  });

  it('lists and updates bug reports', async () => {
    const list = ok({ reports: [fixtureReport], skipped: 0 });
    expect(await api(list).listBugReports('all')).toEqual({
      ok: true,
      data: { reports: [fixtureReport], skipped: 0 },
    });
    expect(JSON.parse(String((list.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({
      action: 'bug-reports.list',
      status: 'all',
      limit: 100,
    });

    const resolved = { ...fixtureReport, status: 'resolved', resolvedAt: '2026-12-09T10:00:00.000Z' };
    const update = ok({ report: resolved });
    expect(await api(update).setBugReportStatus(fixtureReport.id, 'resolved')).toEqual({
      ok: true,
      data: resolved,
    });
  });

  it('makes no request without a session', async () => {
    const fetchMock = ok(fixtureOverview);
    expect(await api(fetchMock, null).overview()).toEqual({ ok: false, reason: 'unauthenticated' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [400, 'invalid-request'],
    [401, 'unauthenticated'],
    [403, 'forbidden'],
    [404, 'not-found'],
    [500, 'http'],
  ] as const)('maps HTTP %i to %s', async (status, reason) => {
    const fetchMock = vi.fn(async () => new Response('{"error":"x"}', { status }));
    expect(await api(fetchMock).overview()).toEqual({ ok: false, reason });
  });

  it('rejects responses that break the contract (e.g. extra personal data)', async () => {
    expect(await api(ok({ ...fixtureOverview, emails: ['a@b.c'] })).overview()).toEqual({
      ok: false,
      reason: 'invalid-response',
    });
    const html = vi.fn(async () => new Response('<html>', { status: 200 }));
    expect(await api(html).overview()).toEqual({ ok: false, reason: 'invalid-response' });
    expect(await api(ok({ nope: 1 })).setBugReportStatus(fixtureReport.id, 'open')).toEqual({
      ok: false,
      reason: 'invalid-response',
    });
  });

  it('reports network failures and timeouts', async () => {
    const offline = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(await api(offline).overview()).toEqual({ ok: false, reason: 'network' });
    const hang = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
        ),
    );
    expect(await api(hang as unknown as typeof fetch).overview()).toEqual({ ok: false, reason: 'timeout' });
  });
});
