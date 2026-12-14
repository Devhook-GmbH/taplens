import { type BuildReport, buildCatalogue, catalogueSafetyIssues, type MetagameSource } from './build.ts';
import { isBasicLand } from './card-key.ts';
import type { MetagameCatalogue } from './catalogue.ts';

/**
 * Orchestration of the weekly catalogue refresh (ADR-0019), with the I/O injected so that every
 * failure path is unit-tested; scripts/metagame/refresh.ts supplies fetch and the file system.
 *
 * Fail-safe by construction: when an upstream (the licensed metagame feed, Scryfall) is down, slow,
 * rate-limited or returns garbage, or when the result is thinner than the safety thresholds, the
 * outcome is `kept` and nothing is written, so the landing page keeps serving the last known good
 * catalogue. A partial source keeps the previous release per format (buildCatalogue).
 */

export type UpstreamFailure = 'network' | 'timeout' | 'http' | 'invalid';

/** A third-party service did not deliver usable data. Its message never contains response bodies. */
export class UpstreamError extends Error {
  // Plain fields, no parameter properties: Node runs scripts/ with type stripping only.
  readonly upstream: string;
  readonly reason: UpstreamFailure;
  readonly httpStatus: number | undefined;

  constructor(upstream: string, reason: UpstreamFailure, httpStatus?: number) {
    super(`${upstream}: ${reason}${httpStatus === undefined ? '' : ` (HTTP ${httpStatus})`}`);
    this.name = 'UpstreamError';
    this.upstream = upstream;
    this.reason = reason;
    this.httpStatus = httpStatus;
  }
}

/** Rate limiting and server errors are worth another try; other 4xx (403 included) are not. */
export const isRetryableStatus = (status: number): boolean => status === 429 || status >= 500;

export interface RequestJsonOptions {
  readonly upstream: string;
  readonly init?: RequestInit;
  readonly timeoutMs?: number;
  /** Extra attempts after the first, for network errors, timeouts, 429 and 5xx. */
  readonly retries?: number;
  /** Pause before attempt n (1-based retry index), injectable for tests. */
  readonly backoff?: (attempt: number) => Promise<void>;
}

const defaultBackoff = (attempt: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, 1_000 * 2 ** (attempt - 1)));

/** GET/POST returning parsed JSON, with a timeout and bounded retries; throws UpstreamError. */
export const requestJson = async (
  fetchImpl: typeof fetch,
  url: string,
  options: RequestJsonOptions,
): Promise<unknown> => {
  const retries = options.retries ?? 2;
  const backoff = options.backoff ?? defaultBackoff;
  let last: UpstreamError = new UpstreamError(options.upstream, 'network');
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await backoff(attempt);
    let response: Response;
    try {
      response = await fetchImpl(url, {
        ...options.init,
        signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
      });
    } catch (error) {
      const timedOut =
        error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      last = new UpstreamError(options.upstream, timedOut ? 'timeout' : 'network');
      continue;
    }
    if (!response.ok) {
      last = new UpstreamError(options.upstream, 'http', response.status);
      await response.body?.cancel().catch(() => undefined);
      if (isRetryableStatus(response.status)) continue;
      throw last;
    }
    try {
      return await response.json();
    } catch {
      throw new UpstreamError(options.upstream, 'invalid');
    }
  }
  throw last;
};

export type RefreshOutcome =
  | {
      readonly kind: 'updated' | 'unchanged';
      readonly catalogue: MetagameCatalogue;
      readonly report: BuildReport;
      readonly cardCount: number;
    }
  | { readonly kind: 'kept'; readonly reasons: readonly string[] };

export interface RefreshPlanDeps {
  /** The archetype source; throws UpstreamError when a remote feed is unavailable. */
  readonly loadSource: () => Promise<MetagameSource>;
  /** Legality bitmask by card name; throws UpstreamError when the legality source is unavailable. */
  readonly fetchLegality: (names: readonly string[]) => Promise<ReadonlyMap<string, number>>;
  /** The release currently published (last known good), if it parses. */
  readonly previous: MetagameCatalogue | undefined;
  readonly today: string;
  readonly thresholds?: {
    readonly minArchetypesPerFormat?: number;
    readonly minTotalArchetypes?: number;
    readonly minLegalityCoverage?: number;
  };
}

/** Builds the next release, or explains why the previous one stays. Only programming errors throw. */
export const planCatalogueRefresh = async (deps: RefreshPlanDeps): Promise<RefreshOutcome> => {
  let source: MetagameSource;
  try {
    source = await deps.loadSource();
  } catch (error) {
    if (error instanceof UpstreamError) return { kind: 'kept', reasons: [error.message] };
    throw error;
  }
  // Cards of the previous release too: a format preserved from it gets fresh legality (bans).
  const names = [
    ...new Set(
      [source.formats, deps.previous?.formats ?? {}].flatMap((formats) =>
        Object.values(formats).flatMap((list) => (list ?? []).flatMap((a) => a.signature.map((c) => c.name))),
      ),
    ),
  ]
    .filter((name) => !isBasicLand(name))
    .sort();
  let legality: ReadonlyMap<string, number>;
  try {
    legality = await deps.fetchLegality(names);
  } catch (error) {
    if (error instanceof UpstreamError) return { kind: 'kept', reasons: [error.message] };
    throw error;
  }
  const { catalogue, changed, report } = buildCatalogue({
    source,
    legality,
    previous: deps.previous,
    today: deps.today,
    ...(deps.thresholds?.minArchetypesPerFormat === undefined
      ? {}
      : { minArchetypesPerFormat: deps.thresholds.minArchetypesPerFormat }),
  });
  const issues = catalogueSafetyIssues(catalogue, {
    ...(deps.thresholds?.minTotalArchetypes === undefined
      ? {}
      : { minTotalArchetypes: deps.thresholds.minTotalArchetypes }),
    ...(deps.thresholds?.minLegalityCoverage === undefined
      ? {}
      : { minLegalityCoverage: deps.thresholds.minLegalityCoverage }),
  });
  if (issues.length > 0) return { kind: 'kept', reasons: issues };
  return { kind: changed ? 'updated' : 'unchanged', catalogue, report, cardCount: names.length };
};
