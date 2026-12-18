import type { CatalogueArchetype, FormatName, MetagameCatalogue } from '@taplens/shared';
import { CatalogueArchetypeSchema, FormatSchema, MAX_CATALOGUE_ARCHETYPES_PER_FORMAT } from '@taplens/shared';
import { METAGAME_API } from '@taplens/shared/endstep';
import {
  LIVE_ARCHETYPES_PER_FORMAT,
  LIVE_LISTED_ARCHETYPES,
  type LiveFormat,
  liveArchetypes,
  liveFormats,
  livePageSize,
  livePopulations,
  liveSignature,
  toCatalogueArchetypes,
  withLiveFormats,
} from '@taplens/shared/metagame/endstep';
import * as z from 'zod/mini';

/**
 * The game client's own public metagame as a live source of archetypes (ADR-0026), on top of the
 * catalogue (bundled seed or the copy published on our site, ADR-0019), which stays the fallback.
 *
 * - Background only, never from the game page, never more than once an hour (the popup, the
 *   dashboard, browser start, a saved match and the overlay at each game ask for it), and only
 *   formats whose data changed on the client (`derivationVersion`), older than a week, or read before
 *   the current `LIVE_REVISION` are read again.
 * - Complete and polite (ADR-0049): one run reads every changed format the client publishes (the
 *   player's own first), two requests at a time, at most `MAX_REQUESTS`. When the client's sliding
 *   rate-limit window (300 a minute, refilled continuously) has fewer than `METAGAME_API.reserve` left,
 *   the run pauses `PAUSE_MS` and goes on, never taking what it leaves the page; after `MAX_PAUSES`, or
 *   on a 429/503, it stops and goes on at the next run.
 * - Every deck of the last 30 days, rated and casual play merged (ADR-0054: Standard and Pioneer have
 *   casual play only), one page of 50 per request. Card lists for the first
 *   `LIVE_ARCHETYPES_PER_FORMAT` archetypes of a format, each from the population it is most played
 *   in; every other deck is kept by its commander(s) or key cards (ADR-0051).
 * - Anonymous: no cookies (`credentials: 'omit'`), no referrer, nothing about the player is sent.
 * - Fail-safe: responses are validated; a format is replaced only by a usable list, never cleared.
 *   Any failure keeps the last good copy, and without one the catalogue alone is used. Never throws.
 */
export const RUN_INTERVAL_MS = 60 * 60 * 1000;
export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/**
 * Every format the client publishes in one run: ~260 requests on 2026-12-17 (ADR-0049), ~390 with
 * both populations, Standard and Pioneer on 2026-12-18 (ADR-0054).
 */
export const MAX_REQUESTS = 600;
/** The client's window refills ~5 requests a second: a short pause, well under a worker's idle stop. */
export const PAUSE_MS = 10_000;
/** Pauses per run at most (~2 minutes): past them the client is busier than its window says. */
export const MAX_PAUSES = 12;
/**
 * How a format's archetypes are built; an entry read by an older revision is read once more.
 * 2 = basic lands in signatures, every Commander deck by its commander(s) (ADR-0048).
 * 3 = every listed deck of every format, past the first 40 by its key cards (ADR-0051).
 * 4 = rated and casual play merged, Standard and Pioneer included (ADR-0054).
 */
export const LIVE_REVISION = 4;
/** Card lists of one run that may fail (timeout, 5xx) and be skipped before the run backs off. */
export const MAX_MISSES = 3;
const CONCURRENCY = 2;
/** The client builds an uncached list on demand (4–8 s seen); a worker is stopped past 30 s. */
const TIMEOUT_MS = 25_000;
/** List pages read per format and population at most (`LIVE_LISTED_ARCHETYPES` decks): a ceiling. */
const MAX_PAGES = Math.ceil(LIVE_LISTED_ARCHETYPES / METAGAME_API.pageSize);

const EntrySchema = z.strictObject({
  formatId: z.string().check(z.minLength(1), z.maxLength(40)),
  derivationVersion: z.nullable(z.number()),
  fetchedAt: z.number().check(z.nonnegative()),
  /** Absent = revision 1 (before ADR-0048). */
  revision: z.optional(z.number().check(z.int(), z.positive())),
  archetypes: z.array(CatalogueArchetypeSchema).check(z.maxLength(MAX_CATALOGUE_ARCHETYPES_PER_FORMAT)),
});
export const LiveCacheSchema = z.strictObject({
  /** When the last run that ended (well or in a failure) started: the hourly gate. */
  checkedAt: z.number().check(z.nonnegative()),
  /** Set while a run is in progress; still there after a run that never ended (its worker stopped). */
  startedAt: z.optional(z.number().check(z.nonnegative())),
  formats: z.partialRecord(FormatSchema, EntrySchema),
});
export type LiveCache = z.infer<typeof LiveCacheSchema>;

export interface LiveStorage {
  getValue(): Promise<unknown>;
  setValue(value: LiveCache): Promise<void>;
}

export type LiveRefreshResult =
  | { readonly status: 'skipped' }
  | {
      readonly status: 'done';
      readonly updated: readonly FormatName[];
      readonly pending: number;
      /** The previous run never ended (its service worker was stopped): this one took over. */
      readonly unfinished?: true;
    }
  | { readonly status: 'failed'; readonly reason: 'network' | 'http' | 'rate-limited' | 'invalid' };

export interface EndstepMetagameDeps {
  readonly storage: LiveStorage;
  /** Formats the player plays (saved decks, recent matches): refreshed first. */
  readonly priority?: () => Promise<readonly FormatName[]>;
  readonly fetch?: typeof fetch;
  readonly now?: () => number;
  readonly sleep?: (ms: number) => Promise<void>;
  /**
   * A cheap extension API call: a worker with only fetches in flight is stopped after 30 s idle, so
   * one is made around each request (slow lists, pauses) to keep a run alive to its end.
   */
  readonly keepAlive?: () => unknown;
}

class Stop extends Error {
  constructor(readonly reason: 'network' | 'http' | 'rate-limited' | 'invalid') {
    super(reason);
  }
}

export class EndstepMetagameSync {
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private cache: LiveCache | null | undefined;
  private inflight: Promise<LiveRefreshResult> | null = null;
  private pauses = 0;
  private misses = 0;
  private merged: { base: MetagameCatalogue; at: LiveCache | null; result: MetagameCatalogue } | null = null;

  constructor(private readonly deps: EndstepMetagameDeps) {
    this.fetchImpl = deps.fetch ?? globalThis.fetch.bind(globalThis);
    this.now = deps.now ?? Date.now;
  }

  /** The catalogue with the live formats in place (same object while nothing changed). */
  async apply(base: MetagameCatalogue): Promise<MetagameCatalogue> {
    const cache = await this.read();
    if (this.merged?.base === base && this.merged.at === cache) return this.merged.result;
    const live: Partial<Record<FormatName, CatalogueArchetype[]>> = {};
    for (const [format, entry] of Object.entries(cache?.formats ?? {}) as Array<
      [FormatName, LiveCache['formats'][FormatName]]
    >)
      if (entry) live[format] = entry.archetypes;
    const result = withLiveFormats(base, live);
    this.merged = { base, at: cache, result };
    return result;
  }

  /** One run when due (or forced); never two at once, never rejects. */
  refresh(options: { force?: boolean } = {}): Promise<LiveRefreshResult> {
    this.inflight ??= this.run(options.force === true)
      .catch(
        (error: unknown): LiveRefreshResult => ({
          status: 'failed',
          reason: error instanceof Stop ? error.reason : 'network',
        }),
      )
      .finally(() => {
        this.inflight = null;
      });
    return this.inflight;
  }

  private async run(force: boolean): Promise<LiveRefreshResult> {
    const { startedAt, ...cache } = (await this.read()) ?? { checkedAt: 0, formats: {} };
    const now = this.now();
    if (!force && now - cache.checkedAt < RUN_INTERVAL_MS && now >= cache.checkedAt)
      return { status: 'skipped' };
    // Marked started, not checked: a run that ends, well or in a failure (the site down or asking us to
    // back off), waits the hour. A `startedAt` found here is a dead run: a background has one service
    // worker at a time and a run in progress in this one is `inflight` (never two at once), so a run its
    // worker never finished (stopped while idle, extension reloaded or updated, browser closed) is tried
    // again at once, at the next trigger or worker start.
    let state: LiveCache = { ...cache, startedAt: now };
    await this.write(state);
    try {
      const result = await this.fetchStale(now, cache, (next) => {
        state = next(state);
        return this.write(state); // progress survives the service worker going to sleep
      });
      return startedAt === undefined ? result : { ...result, unfinished: true };
    } finally {
      const { startedAt: _started, ...finished } = state;
      await this.write({ ...finished, checkedAt: now });
    }
  }

  /** Reads the formats changed on the client (or old, or of an older revision) into the cache. */
  private async fetchStale(
    now: number,
    cache: Pick<LiveCache, 'formats'>,
    save: (next: (state: LiveCache) => LiveCache) => Promise<void>,
  ): Promise<Extract<LiveRefreshResult, { status: 'done' }>> {
    let budget = MAX_REQUESTS;
    this.pauses = 0;
    this.misses = 0;
    const formats = liveFormats(await this.get(METAGAME_API.formats));
    budget--;
    if (formats.length === 0) throw new Stop('invalid');
    const priority = new Set(await (this.deps.priority?.() ?? Promise.resolve([])).catch(() => []));
    const stale = formats
      .filter((f) => {
        const entry = cache.formats[f.format];
        return (
          !entry ||
          entry.formatId !== f.formatId ||
          (f.derivationVersion !== null && entry.derivationVersion !== f.derivationVersion) ||
          now - entry.fetchedAt > MAX_AGE_MS ||
          (entry.revision ?? 1) < LIVE_REVISION
        );
      })
      .sort((a, b) => Number(priority.has(b.format)) - Number(priority.has(a.format)));

    const updated: FormatName[] = [];
    let index = 0;
    for (; index < stale.length; index++) {
      const format = stale[index] as LiveFormat;
      const pages: unknown[] = [];
      for (const population of livePopulations(format))
        for (let page = 1; page <= MAX_PAGES && budget > 0; page++) {
          const body = await this.get(METAGAME_API.archetypes(format.formatId, page, population));
          // The population asked for is the page's, whatever its body says (or leaves out).
          pages.push(
            body !== null && typeof body === 'object' ? { ...body, provenance: { population } } : body,
          );
          budget--;
          if (livePageSize(pages[pages.length - 1]) < METAGAME_API.pageSize) break; // the last page
        }
      const refs = liveArchetypes(pages, LIVE_LISTED_ARCHETYPES);
      const listed = refs.slice(0, LIVE_ARCHETYPES_PER_FORMAT);
      if (listed.length > budget) break; // not enough left for this format: next run
      const withCards = await this.pool(listed, async (ref) => ({
        ...ref,
        signature: liveSignature(
          await this.get(METAGAME_API.cards(format.formatId, ref.slug, ref.population ?? 'rated'), true),
        ),
      }));
      budget -= listed.length;
      // Past the ones read in full, a deck is known by its commander(s) or key cards alone.
      const rest = refs.slice(listed.length).map((ref) => ({ ...ref, signature: [] }));
      const archetypes = toCatalogueArchetypes(format.format, [...withCards, ...rest]);
      if (archetypes.length < 3) continue; // unusable: the last good copy (or the catalogue) stays
      await save((state) => ({
        ...state,
        formats: {
          ...state.formats,
          [format.format]: {
            formatId: format.formatId,
            derivationVersion: format.derivationVersion,
            fetchedAt: now,
            revision: LIVE_REVISION,
            archetypes,
          },
        },
      }));
      updated.push(format.format);
    }
    return { status: 'done', updated, pending: stale.length - index };
  }

  /** At most CONCURRENCY requests at a time; the first hard stop aborts the rest. */
  private async pool<T, R>(items: readonly T[], task: (item: T) => Promise<R>): Promise<R[]> {
    const out: R[] = new Array(items.length);
    let next = 0;
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (next < items.length) {
          const i = next++;
          out[i] = await task(items[i] as T);
        }
      }),
    );
    return out;
  }

  /**
   * GET JSON from the public API; `optional` (a card list): a 4xx (an archetype the client withholds)
   * is null, and so is a timeout or 5xx up to `MAX_MISSES` per run (that archetype is skipped).
   */
  private async get(url: string, optional = false): Promise<unknown> {
    let response: Response;
    const miss = () => optional && ++this.misses <= MAX_MISSES;
    this.deps.keepAlive?.();
    try {
      response = await this.fetchImpl(url, {
        method: 'GET',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      if (miss()) return null;
      throw new Stop('network');
    } finally {
      this.deps.keepAlive?.();
    }
    if (response.status === 429 || response.status === 503) throw new Stop('rate-limited');
    if (!response.ok) {
      if (optional && response.status < 500) return null;
      if (miss()) return null;
      throw new Stop('http');
    }
    const left = Number(response.headers.get('x-ratelimit-remaining') ?? Number.NaN);
    const json: unknown = await response.json().catch(() => null);
    if (Number.isFinite(left) && left < METAGAME_API.reserve) {
      if (++this.pauses > MAX_PAUSES) throw new Stop('rate-limited');
      await (this.deps.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms))))(PAUSE_MS);
    }
    return json;
  }

  private async read(): Promise<LiveCache | null> {
    if (this.cache !== undefined) return this.cache;
    const parsed = LiveCacheSchema.safeParse(await this.deps.storage.getValue().catch(() => null));
    this.cache = parsed.success ? parsed.data : null;
    return this.cache;
  }

  private async write(value: LiveCache): Promise<void> {
    this.cache = value;
    await this.deps.storage.setValue(value).catch(() => undefined);
  }
}
