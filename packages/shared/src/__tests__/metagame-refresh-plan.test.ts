import { describe, expect, it, vi } from 'vitest';
import { buildCatalogue, type MetagameSource, serializeCatalogue } from '../metagame/build.ts';
import { encodeLegality } from '../metagame/legality.ts';
import {
  isRetryableStatus,
  planCatalogueRefresh,
  requestJson,
  UpstreamError,
} from '../metagame/refresh-plan.ts';

const archetype = (id: string, cards: string[]) => ({
  id,
  name: id,
  signature: cards.map((name) => ({ name, weight: 1 })),
});
const source: MetagameSource = {
  source: 'licensed feed',
  formats: {
    modern: [
      archetype('modern-a', ['M1', 'M2']),
      archetype('modern-b', ['M3', 'M4']),
      archetype('modern-c', ['M5', 'M6']),
    ],
    legacy: [
      archetype('legacy-a', ['L1', 'L2']),
      archetype('legacy-b', ['L3', 'L4']),
      archetype('legacy-c', ['L5', 'L6']),
    ],
  },
};
const cards = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6'];
const legalityOf = (names: readonly string[]) =>
  new Map(names.map((n) => [n, encodeLegality(n.startsWith('M') ? ['modern', 'legacy'] : ['legacy'])]));
const previous = buildCatalogue({ source, legality: legalityOf(cards), today: '2026-12-07' }).catalogue;
const thresholds = { minTotalArchetypes: 6 };
const plan = (deps: Partial<Parameters<typeof planCatalogueRefresh>[0]> = {}) =>
  planCatalogueRefresh({
    loadSource: async () => source,
    fetchLegality: async (names) => legalityOf(names),
    previous,
    today: '2026-12-14',
    thresholds,
    ...deps,
  });

const json = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const noWait = async () => undefined;

describe('requestJson (upstream calls of the weekly refresh)', () => {
  it('returns the JSON of a 2xx response', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => json(200, { ok: true }));
    await expect(
      requestJson(fetchImpl as typeof fetch, 'https://feed.example.test', { upstream: 'feed' }),
    ).resolves.toEqual({
      ok: true,
    });
    expect(fetchImpl.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('retries 429, 5xx, network errors and timeouts, then gives up with a typed error', async () => {
    for (const [fail, reason, status] of [
      [async () => json(429), 'http', 429],
      [async () => json(503), 'http', 503],
      [async () => Promise.reject(new TypeError('fetch failed')), 'network', undefined],
      [async () => Promise.reject(new DOMException('slow', 'TimeoutError')), 'timeout', undefined],
    ] as const) {
      const fetchImpl = vi.fn(fail);
      const error = await requestJson(fetchImpl as unknown as typeof fetch, 'https://x.test', {
        upstream: 'feed',
        retries: 2,
        backoff: noWait,
      }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(UpstreamError);
      expect(error).toMatchObject({ reason, httpStatus: status });
      expect(fetchImpl).toHaveBeenCalledTimes(3);
    }
  });

  it('recovers when a retry succeeds', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json(502))
      .mockResolvedValueOnce(json(200, [1]));
    await expect(
      requestJson(fetchImpl, 'https://x.test', { upstream: 'feed', backoff: noWait }),
    ).resolves.toEqual([1]);
  });

  it('does not retry a 403 or other client errors, nor a body that is not JSON', async () => {
    const forbidden = vi.fn(async () => json(403));
    await expect(
      requestJson(forbidden, 'https://x.test', { upstream: 'feed', backoff: noWait }),
    ).rejects.toMatchObject({ reason: 'http', httpStatus: 403, message: 'feed: http (HTTP 403)' });
    expect(forbidden).toHaveBeenCalledTimes(1);
    const html = vi.fn(async () => new Response('<html>Just a moment…</html>', { status: 200 }));
    await expect(requestJson(html, 'https://x.test', { upstream: 'feed' })).rejects.toMatchObject({
      reason: 'invalid',
    });
    expect([429, 500, 503].every(isRetryableStatus)).toBe(true);
    expect([400, 403, 404].some(isRetryableStatus)).toBe(false);
  });
});

describe('planCatalogueRefresh: fail-safe weekly refresh', () => {
  it('keeps the last valid snapshot when the metagame feed is down, blocked or rate-limited', async () => {
    for (const error of [
      new UpstreamError('metagame feed', 'http', 503),
      new UpstreamError('metagame feed', 'http', 403),
      new UpstreamError('metagame feed', 'http', 429),
      new UpstreamError('metagame feed', 'timeout'),
      new UpstreamError('metagame feed', 'invalid'),
    ]) {
      const fetchLegality = vi.fn();
      const outcome = await plan({ loadSource: async () => Promise.reject(error), fetchLegality });
      expect(outcome).toEqual({ kind: 'kept', reasons: [error.message] });
      expect(fetchLegality).not.toHaveBeenCalled();
    }
  });

  it('keeps the last valid snapshot when the legality source is down', async () => {
    const outcome = await plan({
      fetchLegality: async () => Promise.reject(new UpstreamError('Scryfall', 'http', 500)),
    });
    expect(outcome).toEqual({ kind: 'kept', reasons: ['Scryfall: http (HTTP 500)'] });
  });

  it('a partial response keeps the previous archetypes of the formats it left thin', async () => {
    const partial: MetagameSource = {
      source: 'licensed feed',
      formats: { modern: source.formats.modern ?? [], legacy: [archetype('legacy-a', ['L1', 'L2'])] },
    };
    const outcome = await plan({ loadSource: async () => partial });
    expect(outcome.kind).toBe('unchanged');
    if (outcome.kind === 'kept') return;
    expect(outcome.report.preservedFormats).toEqual(['legacy']);
    expect(serializeCatalogue(outcome.catalogue)).toBe(serializeCatalogue(previous));
  });

  it('refuses to publish below the global threshold or without legality data', async () => {
    const thin = await plan({ thresholds: { minTotalArchetypes: 40 } });
    expect(thin).toEqual({ kind: 'kept', reasons: ['only 6 archetypes (minimum 40)'] });
    const blind = await plan({ previous: undefined, fetchLegality: async () => new Map() });
    expect(blind).toMatchObject({ kind: 'kept' });
  });

  it('asks legality for the previous release too, so preserved formats get fresh bans', async () => {
    const fetchLegality = vi.fn(async (names: readonly string[]) => legalityOf(names));
    await plan({ loadSource: async () => ({ source: 'licensed feed', formats: {} }), fetchLegality });
    expect(fetchLegality).toHaveBeenCalledWith([...cards].sort());
  });

  it('publishes a healthy update with a new version', async () => {
    const richer: MetagameSource = {
      ...source,
      formats: {
        ...source.formats,
        modern: [...(source.formats.modern ?? []), archetype('modern-d', ['M1', 'M3'])],
      },
    };
    const outcome = await plan({ loadSource: async () => richer });
    expect(outcome).toMatchObject({ kind: 'updated', catalogue: { version: '2026-12-14' }, cardCount: 12 });
  });

  it('lets programming errors through instead of hiding them as outages', async () => {
    await expect(plan({ loadSource: async () => Promise.reject(new Error('bug')) })).rejects.toThrow('bug');
    await expect(plan({ fetchLegality: async () => Promise.reject(new Error('bug')) })).rejects.toThrow(
      'bug',
    );
  });
});
