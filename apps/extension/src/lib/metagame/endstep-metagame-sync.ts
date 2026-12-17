import type { CatalogueArchetype, FormatName, MetagameCatalogue } from '@taplens/shared';
import { CatalogueArchetypeSchema, FormatSchema, MAX_CATALOGUE_ARCHETYPES_PER_FORMAT } from '@taplens/shared';
import { METAGAME_API } from '@taplens/shared/endstep';
import {
  COMMANDER_FORMATS,
  LIVE_ARCHETYPES_PER_FORMAT,
  LIVE_COMMANDER_ARCHETYPES,
  type LiveFormat,
  liveArchetypes,
  liveFormats,
  livePageSize,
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
 * - Polite: two requests at a time, at most `MAX_REQUESTS` per run; it stops as soon as the client's
 *   rate-limit window has fewer than `METAGAME_API.reserve` requests left, or on a 429/503, and goes
 *   on at the next run. The player's own formats come first.
 * - Card lists for the first `LIVE_ARCHETYPES_PER_FORMAT` archetypes of a format; a Commander format
 *   also lists every other deck by its commander(s), one page of 50 per request (ADR-0048).
 * - Anonymous: no cookies (`credentials: 'omit'`), no referrer, nothing about the player is sent.
 * - Fail-safe: responses are validated; a format is replaced only by a usable list, never cleared.
 *   Any failure keeps the last good copy, and without one the catalogue alone is used. Never throws.
 */
export const RUN_INTERVAL_MS = 60 * 60 * 1000;
export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_REQUESTS = 100;
/**
 * A run started this long ago and never finished (its service worker was stopped) may be tried again;
 * long enough for a live run to end (two requests at a time, 10 s timeout each).
 */
export const RETRY_UNFINISHED_MS = 2 * 60 * 1000;
/**
 * How a format's archetypes are built; an entry read by an older revision is read once more.
 * 2 = basic lands in signatures, every Commander deck by its commander(s) (ADR-0048).
 */
export const LIVE_REVISION = 2;
const CONCURRENCY = 2;
const TIMEOUT_MS = 10_000;
/** List pages read per Commander format at most (`LIVE_COMMANDER_ARCHETYPES` decks). */
const MAX_PAGES = Math.ceil(LIVE_COMMANDER_ARCHETYPES / METAGAME_API.pageSize);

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
  /** Set while a run is in progress; still there after a run that never ended. */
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
    const within = (at: number | undefined, ms: number) => at !== undefined && now - at < ms && now >= at;
    if (!force && (within(cache.checkedAt, RUN_INTERVAL_MS) || within(startedAt, RETRY_UNFINISHED_MS)))
      return { status: 'skipped' };
    // Marked started, not checked: a run that ends, well or in a failure (the site down or asking us to
    // back off), waits the hour; one the service worker never finishes (extension reloaded or updated,
    // browser closed) is tried again after RETRY_UNFINISHED_MS instead of leaving nothing for an hour.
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
      const commander = COMMANDER_FORMATS.has(format.format);
      const pages: unknown[] = [];
      for (let page = 1; page <= (commander ? MAX_PAGES : 1) && budget > 0; page++) {
        pages.push(await this.get(METAGAME_API.archetypes(format.formatId, page)));
        budget--;
        if (livePageSize(pages[pages.length - 1]) < METAGAME_API.pageSize) break; // the last page
      }
      const refs = liveArchetypes(pages, commander ? LIVE_COMMANDER_ARCHETYPES : LIVE_ARCHETYPES_PER_FORMAT);
      const listed = refs.slice(0, LIVE_ARCHETYPES_PER_FORMAT);
      if (listed.length > budget) break; // not enough left for this format: next run
      const withCards = await this.pool(listed, async (ref) => ({
        ...ref,
        signature: liveSignature(await this.get(METAGAME_API.cards(format.formatId, ref.slug), true)),
      }));
      budget -= listed.length;
      // Past the ones read in full, a Commander deck is known by its commander(s) alone.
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

  /** GET JSON from the public API; `optional`: a 4xx (an archetype the client withholds) is null. */
  private async get(url: string, optional = false): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: 'GET',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new Stop('network');
    }
    if (response.status === 429 || response.status === 503) throw new Stop('rate-limited');
    if (!response.ok) {
      if (optional && response.status >= 400 && response.status < 500) return null;
      throw new Stop('http');
    }
    const left = Number(response.headers.get('x-ratelimit-remaining') ?? Number.NaN);
    const json: unknown = await response.json().catch(() => null);
    if (Number.isFinite(left) && left < METAGAME_API.reserve) throw new Stop('rate-limited');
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
