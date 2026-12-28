import { describe, expect, it, vi } from 'vitest';
import { EXPOSITION_CONTENT_TYPE } from './exposition.ts';
import {
  bearerMatches,
  createMetricsHandler,
  type MetricsPorts,
  MIN_METRICS_TOKEN_LENGTH,
} from './handler.ts';

const TOKEN = 'test-token-0123456789abcdef0123456789abcdef';
const URL_ = 'https://project.test/functions/v1/metrics';

const setup = (
  config: { enabled?: boolean; token?: string | undefined } = {},
  ports: Partial<MetricsPorts> = {},
) => {
  const readSnapshot = vi.fn(async () => [{ metric: 'business_users', labels: {}, value: 7 }]);
  const log = vi.fn();
  const handle = createMetricsHandler(
    { enabled: config.enabled ?? true, token: 'token' in config ? config.token : TOKEN, log },
    { readSnapshot, ...ports },
  );
  return { handle, readSnapshot, log };
};

const get = (authorization?: string, method = 'GET') =>
  new Request(URL_, { method, headers: authorization ? { authorization } : {} });

describe('createMetricsHandler', () => {
  it('answers 404 to everything while disabled, without reading the database', async () => {
    const { handle, readSnapshot } = setup({ enabled: false });
    for (const req of [get(`Bearer ${TOKEN}`), get(undefined, 'POST')]) {
      const res = await handle(req);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe('');
    }
    expect(readSnapshot).not.toHaveBeenCalled();
  });

  it('serves the exposition with the right content type to the right token', async () => {
    const { handle } = setup();
    const res = await handle(get(`Bearer ${TOKEN}`));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe(EXPOSITION_CONTENT_TYPE);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.text()).toContain('business_users 7\n');
  });

  it.each([
    ['no header', undefined],
    ['wrong token', `Bearer ${TOKEN}x`],
    ['token prefix', `Bearer ${TOKEN.slice(0, -1)}`],
    ['other scheme', `Basic ${TOKEN}`],
    ['empty bearer', 'Bearer '],
  ])('answers 401 with an empty body: %s', async (_case, authorization) => {
    const { handle, readSnapshot } = setup();
    const res = await handle(get(authorization));
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toBe('Bearer');
    expect(await res.text()).toBe('');
    expect(readSnapshot).not.toHaveBeenCalled();
  });

  it('refuses every method but GET', async () => {
    const { handle } = setup();
    for (const method of ['POST', 'PUT', 'DELETE', 'HEAD', 'OPTIONS']) {
      const res = await handle(get(`Bearer ${TOKEN}`, method));
      expect(res.status).toBe(405);
      expect(res.headers.get('allow')).toBe('GET');
    }
  });

  it('answers 503 when enabled without a long enough token, and logs no secret', async () => {
    for (const token of [undefined, '', 'x'.repeat(MIN_METRICS_TOKEN_LENGTH - 1)]) {
      const { handle, log, readSnapshot } = setup({ token });
      const res = await handle(get(`Bearer ${token ?? ''}`));
      expect(res.status).toBe(503);
      expect(log).toHaveBeenCalledWith('enabled without a valid token');
      expect(readSnapshot).not.toHaveBeenCalled();
    }
  });

  it('answers 503 when the snapshot cannot be read, logging the error code only', async () => {
    const { handle, log } = setup(
      {},
      { readSnapshot: async () => Promise.reject(new Error('read failed (42501)')) },
    );
    const res = await handle(get(`Bearer ${TOKEN}`));
    expect(res.status).toBe(503);
    expect(log).toHaveBeenCalledWith('read failed (42501)');
    expect(JSON.stringify(log.mock.calls)).not.toContain(TOKEN);
  });

  it('logs a generic event when the snapshot read rejects with a non-Error, and works without a logger', async () => {
    const { handle, log } = setup({}, { readSnapshot: async () => Promise.reject('boom') });
    expect((await handle(get(`Bearer ${TOKEN}`))).status).toBe(503);
    expect(log).toHaveBeenCalledWith('snapshot read failed');
    const silent = createMetricsHandler(
      { enabled: true, token: undefined },
      { readSnapshot: async () => [] },
    );
    expect((await silent(get(`Bearer ${TOKEN}`))).status).toBe(503);
  });
});

describe('bearerMatches', () => {
  it('accepts the scheme in any case and trailing spaces', async () => {
    expect(await bearerMatches(`bearer ${TOKEN}`, TOKEN)).toBe(true);
    expect(await bearerMatches(`BEARER ${TOKEN}  `, TOKEN)).toBe(true);
  });

  it('rejects missing, empty, extra or different tokens', async () => {
    expect(await bearerMatches(null, TOKEN)).toBe(false);
    expect(await bearerMatches('Bearer', TOKEN)).toBe(false);
    expect(await bearerMatches(`Bearer ${TOKEN} extra`, TOKEN)).toBe(false);
    expect(await bearerMatches(`Bearer ${TOKEN.toUpperCase()}`, TOKEN)).toBe(false);
  });

  it('never matches an empty secret', async () => {
    expect(await bearerMatches('Bearer ', '')).toBe(false);
  });
});
