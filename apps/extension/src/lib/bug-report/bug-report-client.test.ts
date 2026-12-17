import { describe, expect, it, vi } from 'vitest';
import { BugReportClient } from './bug-report-client';

const snapshot = {
  extensionVersion: '0.1.0',
  browser: 'chrome',
  contractVersion: '2026.12.08',
  overlayCollapsed: false,
  matchesStored: 2,
  events: [],
};

const client = (fetchImpl?: typeof fetch, timeoutMs?: number) => {
  const fetchMock = fetchImpl ?? vi.fn(async () => new Response('{}', { status: 202 }));
  return {
    fetchMock,
    reports: new BugReportClient({
      endpoint: 'https://api.example.test/bug-report-ingest',
      fetch: fetchMock as typeof fetch,
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
    }),
  };
};

describe('BugReportClient', () => {
  it('sends the redacted report without credentials', async () => {
    const { reports, fetchMock } = client();
    await expect(
      reports.send({ snapshot, description: 'Crashed, reach me at me@example.com' }),
    ).resolves.toEqual({ status: 'sent' });
    const [url, init] = vi.mocked(fetchMock).mock.calls[0] ?? [];
    expect(url).toBe('https://api.example.test/bug-report-ingest');
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit' });
    expect(JSON.parse(String(init?.body))).toEqual({ snapshot, description: 'Crashed, reach me at [email]' });
  });

  it('returns the reference from the receipt, and still succeeds without one (older server)', async () => {
    const id = '3f2b8c1e-9a7d-4e21-b0c4-5d6e7f8a9b0c';
    const withId = client(
      vi.fn(async () => new Response(JSON.stringify({ accepted: true, id }), { status: 202 })),
    );
    await expect(withId.reports.send({ snapshot })).resolves.toEqual({ status: 'sent', reportId: id });
    const legacy = client(vi.fn(async () => new Response('{"accepted":true}', { status: 202 })));
    await expect(legacy.reports.send({ snapshot })).resolves.toEqual({ status: 'sent' });
    const garbled = client(vi.fn(async () => new Response('not json', { status: 202 })));
    await expect(garbled.reports.send({ snapshot })).resolves.toEqual({ status: 'sent' });
  });

  it('reports the database quota (429) as an HTTP failure', async () => {
    const { reports } = client(vi.fn(async () => new Response('{"error":"rate_limited"}', { status: 429 })));
    await expect(reports.send({ snapshot })).resolves.toEqual({
      status: 'failed',
      reason: 'http',
      httpStatus: 429,
    });
  });

  it('rejects payloads outside the privacy contract without any network call', async () => {
    const { reports, fetchMock } = client();
    await expect(reports.send({ snapshot: { ...snapshot, url: 'https://x' } })).resolves.toEqual({
      status: 'rejected',
      reason: 'invalid-report',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports HTTP errors with their status', async () => {
    const { reports } = client(vi.fn(async () => new Response('', { status: 503 })));
    await expect(reports.send({ snapshot })).resolves.toEqual({
      status: 'failed',
      reason: 'http',
      httpStatus: 503,
    });
  });

  it('reports network failures and timeouts as typed results', async () => {
    const offline = client(vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(offline.reports.send({ snapshot })).resolves.toEqual({
      status: 'failed',
      reason: 'network',
    });

    const slow = client(
      vi.fn(
        (_url: string | URL | Request, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) =>
            init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
          ),
      ) as typeof fetch,
      10,
    );
    await expect(slow.reports.send({ snapshot })).resolves.toEqual({ status: 'failed', reason: 'timeout' });
  });
});
