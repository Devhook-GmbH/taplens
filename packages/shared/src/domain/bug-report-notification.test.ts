import { describe, expect, it, vi } from 'vitest';
import { bugReportNotificationEmail, createBugReportNotifier } from './bug-report-notification.ts';

const ID = '3f2b8c1e-9a7d-4e21-b0c4-5d6e7f8a9b0c';
const admins = new Set(['ops@example.test']);

const notifier = (overrides: Partial<Parameters<typeof createBugReportNotifier>[0]> = {}) => {
  const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
  return {
    fetchMock,
    notify: createBugReportNotifier({
      apiKey: 're_test',
      from: 'TapLens <ops@example.test>',
      to: admins,
      siteUrl: 'https://site.example',
      fetch: fetchMock as typeof fetch,
      ...overrides,
    }),
  };
};

describe('bug-report notification', () => {
  it('e-mails the admins only the reference and the dashboard link', async () => {
    const { notify, fetchMock } = notifier();
    await expect(notify(ID)).resolves.toBe('sent');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      authorization: 'Bearer re_test',
      'idempotency-key': `bug-report-${ID}`,
    });
    const body = JSON.parse(String(init.body));
    expect(Object.keys(body).sort()).toEqual(['from', 'subject', 'text', 'to']);
    expect(body.to).toEqual(['ops@example.test']);
    expect(body.text).toContain(ID);
    expect(body.text).toContain('https://site.example/admin');
  });

  it('never puts report content in the e-mail: the builder takes only the id', () => {
    const email = bugReportNotificationEmail(ID, 'https://site.example/');
    expect(email.subject).toBe('TapLens: new bug report 3f2b8c1e');
    expect(email.text.split('\n')).toEqual([
      'A new bug report arrived.',
      '',
      `Reference: ${ID}`,
      'Read and triage it in the admin dashboard: https://site.example/admin',
      '',
      'This e-mail never contains the report itself.',
    ]);
  });

  it.each([
    ['no API key', { apiKey: undefined }],
    ['no sender', { from: '' }],
    ['no admins', { to: new Set<string>() }],
    ['no site', { siteUrl: undefined }],
    ['a malformed site', { siteUrl: 'not a url' }],
  ])('skips without a network call when configuration is missing: %s', async (_case, overrides) => {
    const { notify, fetchMock } = notifier(overrides);
    await expect(notify(ID)).resolves.toBe('skipped');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('skips an id that is not a UUID (nothing else can reach the e-mail)', async () => {
    const { notify, fetchMock } = notifier();
    await expect(notify('<script>')).resolves.toBe('skipped');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports HTTP errors, network errors and timeouts as failed, never throws', async () => {
    const http = notifier({ fetch: vi.fn(async () => new Response('', { status: 500 })) as typeof fetch });
    await expect(http.notify(ID)).resolves.toBe('failed');
    const offline = notifier({
      fetch: vi.fn(() => Promise.reject(new TypeError('offline'))) as typeof fetch,
    });
    await expect(offline.notify(ID)).resolves.toBe('failed');
    const slow = notifier({
      timeoutMs: 5,
      fetch: vi.fn(
        (_url: string | URL | Request, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) =>
            init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
          ),
      ) as typeof fetch,
    });
    await expect(slow.notify(ID)).resolves.toBe('failed');
  });
});
