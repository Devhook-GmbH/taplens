import {
  compareCatalogueVersions,
  type MetagameCatalogue,
  MetagameCatalogueSchema,
  MetagameClassifier,
  newestCatalogue,
} from '@taplens/shared';
import * as z from 'zod/mini';

/**
 * Weekly metagame catalogue (ADR-0019), kept fresh without ever slowing a game:
 *  - the bundled seed (meta/archetypes.json inside the extension) works fully offline;
 *  - at most once every 24 h, and only outside matches (browser start, install/update, after a match
 *    is saved, when the popup or dashboard opens), the background asks our own site for the
 *    published copy, revalidated by ETag: the request uses `cache: 'no-cache'`, so the browser's
 *    HTTP cache sends `If-None-Match` itself and an unchanged file costs a `304 Not Modified` on the
 *    wire. The header is deliberately not set by script: a scripted `If-None-Match` is not
 *    CORS-safelisted and needs a preflight, which the static host answers with 405 (verified
 *    2026-12-14). Unchanged = same ETag (exposed by /meta/* in _headers) or an explicit 304;
 *  - a 200 is validated with the shared Zod schema and cached in storage.local; only a valid copy
 *    newer than both the seed and the cached copy is ever used. A failure (offline, CORS, timeout,
 *    HTTP error, invalid or older data) never clears or overwrites a valid cached copy: the last
 *    valid catalogue stays in use indefinitely. No identifiers, cookies or referrer are sent;
 *    failures never throw.
 */
export const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;
const MAX_BYTES = 512 * 1024;

export const CachedCatalogueSchema = z.strictObject({
  etag: z.nullable(z.string().check(z.maxLength(200))),
  checkedAt: z.number().check(z.int(), z.nonnegative()),
  catalogue: z.nullable(MetagameCatalogueSchema),
});
export type CachedCatalogue = z.infer<typeof CachedCatalogueSchema>;

export interface CatalogueStorage {
  getValue(): Promise<unknown>;
  setValue(value: CachedCatalogue): Promise<void>;
}

export type RefreshResult =
  | { readonly status: 'skipped'; readonly reason: 'not-due' | 'no-site' }
  | { readonly status: 'not-modified' }
  | { readonly status: 'updated'; readonly version: string }
  | { readonly status: 'kept'; readonly reason: 'older' | 'invalid' }
  | {
      readonly status: 'failed';
      /** `network` includes a CORS rejection (the browser reports it as a network error). */
      readonly reason: 'network' | 'timeout' | 'http' | 'too-large' | 'unexpected';
      readonly httpStatus?: number;
    };

export interface CatalogueSyncDeps {
  /**
   * Published copy on our own site, `${WXT_SITE_URL}/meta/archetypes.json` (validated env), or `null`
   * when this build has no site to ask (a local dev site): the bundled seed is then the catalogue and
   * no request is ever made, so a dev server that is down can never log a network/CORS error.
   */
  readonly url: string | null;
  readonly storage: CatalogueStorage;
  /** The catalogue bundled with this build (offline seed). */
  readonly bundled: () => Promise<MetagameCatalogue>;
  readonly fetch?: typeof fetch;
  readonly now?: () => number;
}

export class CatalogueSync {
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private active: { catalogue: MetagameCatalogue; classifier: MetagameClassifier } | null = null;
  private inflight: Promise<RefreshResult> | null = null;

  constructor(private readonly deps: CatalogueSyncDeps) {
    this.fetchImpl = deps.fetch ?? globalThis.fetch.bind(globalThis);
    this.now = deps.now ?? Date.now;
  }

  /** The catalogue in use: the cached published copy if valid and newer, else the bundled seed. */
  async current(): Promise<{ catalogue: MetagameCatalogue; classifier: MetagameClassifier }> {
    if (this.active) return this.active;
    const bundled = await this.deps.bundled();
    const cached = await this.readCache();
    return this.use(newestCatalogue(bundled, cached?.catalogue ?? null));
  }

  /**
   * Checks the published copy when due (or forced); never runs twice at once and never rejects:
   * any failure (offline, CORS, a bundled seed that cannot be read) becomes a `failed` result, and
   * the catalogue in use stays the cached copy or the bundled seed.
   */
  refresh(options: { force?: boolean } = {}): Promise<RefreshResult> {
    this.inflight ??= this.doRefresh(options.force === true)
      .catch((): RefreshResult => ({ status: 'failed', reason: 'unexpected' }))
      .finally(() => {
        this.inflight = null;
      });
    return this.inflight;
  }

  private async doRefresh(force: boolean): Promise<RefreshResult> {
    const url = this.deps.url;
    if (url === null) return { status: 'skipped', reason: 'no-site' };
    const cached = await this.readCache();
    const now = this.now();
    if (!force && cached && now - cached.checkedAt < CHECK_INTERVAL_MS && now >= cached.checkedAt)
      return { status: 'skipped', reason: 'not-due' };
    // Record the attempt first: a failing site is asked again tomorrow, not on every wake-up.
    const base: CachedCatalogue = {
      etag: cached?.etag ?? null,
      checkedAt: now,
      catalogue: cached?.catalogue ?? null,
    };
    await this.writeCache(base);

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: 'GET',
        credentials: 'omit',
        cache: 'no-cache',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
      return { status: 'failed', reason: timedOut ? 'timeout' : 'network' };
    }
    if (response.status === 304) return { status: 'not-modified' };
    if (!response.ok) return { status: 'failed', reason: 'http', httpStatus: response.status };
    const etag = response.headers.get('etag');
    if (etag !== null && etag === base.etag) return { status: 'not-modified' };
    const declared = Number(response.headers.get('content-length') ?? '0');
    if (declared > MAX_BYTES) return { status: 'failed', reason: 'too-large' };

    const text = await response.text().catch(() => '');
    if (text.length > MAX_BYTES) return { status: 'failed', reason: 'too-large' };
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return { status: 'kept', reason: 'invalid' };
    }
    const parsed = MetagameCatalogueSchema.safeParse(json);
    if (!parsed.success) return { status: 'kept', reason: 'invalid' };
    // Last known good: only a valid copy newer than everything this device already has (the seed
    // and a valid cached copy) replaces it. An older one (a rollback on the site, a stale CDN
    // edge) never overwrites or clears the cache; its ETag is kept so it is not re-downloaded.
    const bundled = await this.deps.bundled();
    const inUse = newestCatalogue(bundled, base.catalogue);
    if (compareCatalogueVersions(parsed.data.version, inUse.version) <= 0) {
      await this.writeCache({ ...base, etag });
      this.use(inUse);
      return { status: 'kept', reason: 'older' };
    }
    await this.writeCache({ etag, checkedAt: now, catalogue: parsed.data });
    this.use(parsed.data);
    return { status: 'updated', version: parsed.data.version };
  }

  private use(catalogue: MetagameCatalogue) {
    if (this.active?.catalogue === catalogue) return this.active;
    this.active = { catalogue, classifier: new MetagameClassifier(catalogue) };
    return this.active;
  }

  /**
   * The stored entry, salvaging a valid catalogue even when the bookkeeping fields are unreadable
   * (e.g. written by another version): a corrupt `etag`/`checkedAt` must never cost the catalogue.
   */
  private async readCache(): Promise<CachedCatalogue | null> {
    const raw = await this.deps.storage.getValue().catch(() => null);
    const parsed = CachedCatalogueSchema.safeParse(raw);
    if (parsed.success) return parsed.data;
    if (typeof raw !== 'object' || raw === null || !('catalogue' in raw)) return null;
    const catalogue = MetagameCatalogueSchema.safeParse(raw.catalogue);
    return catalogue.success ? { etag: null, checkedAt: 0, catalogue: catalogue.data } : null;
  }

  private async writeCache(value: CachedCatalogue): Promise<void> {
    await this.deps.storage.setValue(value).catch(() => undefined);
  }
}

/** Reads the catalogue bundled with the extension (public asset, never fetched over the network). */
export const loadBundledCatalogue = async (
  url: string,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<MetagameCatalogue> => {
  const response = await fetchImpl(url);
  return MetagameCatalogueSchema.parse(await response.json());
};
