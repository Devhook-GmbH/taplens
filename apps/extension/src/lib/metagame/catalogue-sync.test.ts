import type { MetagameCatalogue } from '@taplens/shared';
import { describe, expect, it, vi } from 'vitest';
import {
  type CachedCatalogue,
  CatalogueSync,
  CHECK_INTERVAL_MS,
  loadBundledCatalogue,
} from './catalogue-sync';
import { seedCatalogue } from './seed';

const URL_ = 'https://site.example.test/meta/archetypes.json';
const newer: MetagameCatalogue = { ...seedCatalogue, version: '2099-01-01' };

const memory = (initial: unknown = null) => {
  let value = initial;
  return {
    getValue: vi.fn(async () => value),
    setValue: vi.fn(async (next: CachedCatalogue) => {
      value = next;
    }),
    get value() {
      return value as CachedCatalogue | null;
    },
  };
};
const response = (status: number, body = '', headers: Record<string, string> = {}) =>
  new Response(status === 304 ? null : body, { status, headers });

const setup = (opts: { cache?: unknown; fetch?: typeof fetch; now?: number; url?: string | null } = {}) => {
  const storage = memory(opts.cache);
  let now = opts.now ?? 1_000_000;
  const fetchImpl = vi.fn(opts.fetch ?? (async () => response(200, JSON.stringify(newer), { etag: '"v2"' })));
  const sync = new CatalogueSync({
    url: opts.url === undefined ? URL_ : opts.url,
    storage,
    bundled: async () => seedCatalogue,
    fetch: fetchImpl as unknown as typeof fetch,
    now: () => now,
  });
  return { sync, storage, fetchImpl, advance: (ms: number) => (now += ms) };
};

describe('CatalogueSync (ADR-0019)', () => {
  it('treats a CORS or network rejection as a quiet failure and keeps the bundled seed', async () => {
    const cors = async () => Promise.reject(new TypeError('Failed to fetch'));
    const { sync } = setup({ fetch: cors as unknown as typeof fetch });
    await expect(sync.refresh({ force: true })).resolves.toEqual({ status: 'failed', reason: 'network' });
    expect((await sync.current()).catalogue).toBe(seedCatalogue);
  });

  it('without a site to ask (a local dev site) never makes a request and uses the bundled seed', async () => {
    const { sync, fetchImpl, storage } = setup({ url: null });
    await expect(sync.refresh({ force: true })).resolves.toEqual({ status: 'skipped', reason: 'no-site' });
    await expect(sync.refresh()).resolves.toEqual({ status: 'skipped', reason: 'no-site' });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(storage.setValue).not.toHaveBeenCalled();
    expect((await sync.current()).catalogue).toBe(seedCatalogue);
  });

  it('never rejects, even when the bundled seed cannot be read during a refresh', async () => {
    const storage = memory();
    const sync = new CatalogueSync({
      url: URL_,
      storage,
      bundled: async () => Promise.reject(new Error('seed unreadable')),
      fetch: (async () => response(200, JSON.stringify(newer), { etag: '"v2"' })) as unknown as typeof fetch,
      now: () => 1_000_000,
    });
    await expect(sync.refresh({ force: true })).resolves.toEqual({ status: 'failed', reason: 'unexpected' });
    // The attempt is still recorded: the site is not asked again on every wake-up.
    expect(storage.value).toMatchObject({ checkedAt: 1_000_000 });
  });

  it('uses the bundled seed until a newer valid copy is downloaded, then caches it with its ETag', async () => {
    const { sync, storage, fetchImpl } = setup();
    expect((await sync.current()).catalogue).toBe(seedCatalogue);
    expect(await sync.refresh()).toEqual({ status: 'updated', version: '2099-01-01' });
    expect((await sync.current()).catalogue.version).toBe('2099-01-01');
    expect(storage.value).toMatchObject({ etag: '"v2"', checkedAt: 1_000_000 });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(URL_);
    expect(init).toMatchObject({
      method: 'GET',
      credentials: 'omit',
      cache: 'no-cache',
      referrerPolicy: 'no-referrer',
    });
    // No scripted If-None-Match: it would need a CORS preflight (the browser cache revalidates).
    expect((init as RequestInit).headers).toBeUndefined();
  });

  it('checks at most once a day; the same ETag or a 304 means unchanged and keeps the cache', async () => {
    const cache: CachedCatalogue = { etag: '"v2"', checkedAt: 1_000_000, catalogue: newer };
    const sameEtag = async () => response(200, 'not even parsed', { etag: '"v2"' });
    const { sync, fetchImpl, advance } = setup({ cache, fetch: sameEtag });
    expect(await sync.refresh()).toEqual({ status: 'skipped', reason: 'not-due' });
    expect(fetchImpl).not.toHaveBeenCalled();
    advance(CHECK_INTERVAL_MS);
    expect(await sync.refresh()).toEqual({ status: 'not-modified' });
    expect((await sync.current()).catalogue.version).toBe('2099-01-01');
    const explicit = setup({ cache: { ...cache, checkedAt: 0 }, fetch: async () => response(304) });
    expect(await explicit.sync.refresh({ force: true })).toEqual({ status: 'not-modified' });
  });

  it('a forced refresh ignores the interval; concurrent refreshes share one request', async () => {
    const cache: CachedCatalogue = { etag: null, checkedAt: 1_000_000, catalogue: null };
    const { sync, fetchImpl } = setup({ cache });
    const [a, b] = await Promise.all([sync.refresh({ force: true }), sync.refresh({ force: true })]);
    expect(a).toEqual(b);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('keeps the seed when the published copy is not newer, invalid or not JSON', async () => {
    for (const body of [
      JSON.stringify(seedCatalogue),
      JSON.stringify({ ...newer, legality: 'x' }),
      '<html>',
    ]) {
      const { sync } = setup({ fetch: async () => response(200, body, { etag: '"e"' }) });
      const result = await sync.refresh();
      expect(result.status).toBe('kept');
      expect((await sync.current()).catalogue).toBe(seedCatalogue);
    }
  });

  it('reports network, timeout, HTTP and size failures without throwing, and records the attempt', async () => {
    const cases: Array<[typeof fetch, string]> = [
      [async () => Promise.reject(new TypeError('offline')), 'network'],
      [async () => Promise.reject(new DOMException('t', 'TimeoutError')), 'timeout'],
      [async () => response(503), 'http'],
      [async () => response(200, '{}', { 'content-length': String(10 * 1024 * 1024) }), 'too-large'],
      [async () => response(200, ' '.repeat(600 * 1024)), 'too-large'],
    ];
    for (const [fetchImpl, reason] of cases) {
      const { sync, storage } = setup({ fetch: fetchImpl });
      expect(await sync.refresh()).toMatchObject({ status: 'failed', reason });
      expect(storage.value?.checkedAt).toBe(1_000_000);
    }
  });

  it('ignores a corrupt cache and a clock that went backwards', async () => {
    const { sync, fetchImpl } = setup({ cache: { etag: 1, checkedAt: 'x' } });
    expect((await sync.current()).catalogue).toBe(seedCatalogue);
    await sync.refresh();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const future = setup({ cache: { etag: null, checkedAt: 5_000_000, catalogue: null }, now: 1_000 });
    await future.sync.refresh();
    expect(future.fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('never clears or overwrites a valid cached copy when the check fails or the data is bad', async () => {
    const cached: CachedCatalogue = { etag: '"v2"', checkedAt: 0, catalogue: newer };
    const middle = { ...seedCatalogue, version: '2098-01-01' };
    const cases: Array<[typeof fetch, string]> = [
      [async () => Promise.reject(new TypeError('Failed to fetch')), 'failed'],
      [async () => Promise.reject(new DOMException('t', 'TimeoutError')), 'failed'],
      [async () => response(403), 'failed'],
      [async () => response(429), 'failed'],
      [async () => response(503), 'failed'],
      [async () => response(200, '<html>'), 'kept'],
      [async () => response(200, JSON.stringify({ ...newer, version: '2100-01-01', legality: 'x' })), 'kept'],
      // Newer than the seed but older than the cached copy (site rollback, stale edge).
      [async () => response(200, JSON.stringify(middle), { etag: '"old"' }), 'kept'],
      [async () => response(200, JSON.stringify(seedCatalogue), { etag: '"seed"' }), 'kept'],
    ];
    for (const [fetchImpl, status] of cases) {
      const { sync, storage } = setup({ cache: cached, fetch: fetchImpl, now: CHECK_INTERVAL_MS * 2 });
      expect((await sync.refresh()).status).toBe(status);
      expect(storage.value?.catalogue).toEqual(newer);
      expect((await sync.current()).catalogue.version).toBe('2099-01-01');
    }
  });

  it('salvages a valid cached catalogue whose bookkeeping fields are corrupt', async () => {
    const { sync, fetchImpl } = setup({
      cache: { etag: 42, checkedAt: 'yesterday', catalogue: newer },
      fetch: async () => Promise.reject(new TypeError('offline')),
      now: CHECK_INTERVAL_MS * 2,
    });
    expect((await sync.current()).catalogue.version).toBe('2099-01-01');
    expect(await sync.refresh()).toMatchObject({ status: 'failed', reason: 'network' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect((await sync.current()).catalogue.version).toBe('2099-01-01');
  });

  it('adopts a newer catalogue that carries formats and legality bits this version does not know', async () => {
    const future = {
      ...newer,
      version: '2100-01-01',
      formats: { ...newer.formats, 'future-format': [{ id: 'x', name: 'X', signature: [] }] },
      legality: { ...newer.legality, 'Future Card': 2 ** 20 + 1 },
    };
    const { sync } = setup({ fetch: async () => response(200, JSON.stringify(future)) });
    expect(await sync.refresh({ force: true })).toEqual({ status: 'updated', version: '2100-01-01' });
    const { catalogue } = await sync.current();
    expect(Object.keys(catalogue.formats)).not.toContain('future-format');
    expect(catalogue.legality['Future Card']).toBe(1);
  });

  it('survives a storage that fails', async () => {
    const sync = new CatalogueSync({
      url: URL_,
      storage: {
        getValue: async () => Promise.reject(new Error('x')),
        setValue: async () => Promise.reject(new Error('x')),
      },
      bundled: async () => seedCatalogue,
      fetch: (async () => response(200, JSON.stringify(newer))) as typeof fetch,
    });
    expect(await sync.refresh()).toMatchObject({ status: 'updated' });
  });

  it('loads and validates the bundled asset', async () => {
    const ok = (async () => response(200, JSON.stringify(seedCatalogue))) as typeof fetch;
    expect((await loadBundledCatalogue('chrome-extension://x/meta/archetypes.json', ok)).version).toBe(
      seedCatalogue.version,
    );
    const bad = (async () => response(200, '{}')) as typeof fetch;
    await expect(loadBundledCatalogue('x', bad)).rejects.toThrow();
  });
});
