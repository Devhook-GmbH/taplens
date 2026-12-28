// The `metrics` Edge Function as a pure request → response mapping (ADR-0065): a read-only Prometheus
// endpoint behind a dedicated bearer token, off unless the deployment enables it.
import { EXPOSITION_CONTENT_TYPE, type MetricSample, renderExposition } from './exposition.ts';

/** Shorter tokens are refused: the endpoint answers 503 until a proper secret is configured. */
export const MIN_METRICS_TOKEN_LENGTH = 32;

export interface MetricsConfig {
  /** Off by default: a disabled endpoint answers 404 to everything, like a function that does not exist. */
  readonly enabled: boolean;
  /** Dedicated secret (never the service-role or anon key). */
  readonly token: string | undefined;
  /** Error codes only: never a token, a header or a body. */
  readonly log?: (event: string) => void;
}

export interface MetricsPorts {
  /** Reads the precomputed snapshot; throws when the database cannot be read. */
  readonly readSnapshot: () => Promise<readonly MetricSample[]>;
}

const encoder = new TextEncoder();

const digest = async (value: string): Promise<Uint8Array> =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));

/**
 * Compares the presented bearer token with the secret in constant time: both sides are hashed first,
 * so neither the length nor the first differing byte of the secret changes the comparison's duration.
 */
export const bearerMatches = async (authorization: string | null, secret: string): Promise<boolean> => {
  const match = /^Bearer[ ]+(\S+)[ ]*$/i.exec(authorization ?? '');
  const presented = match?.[1] ?? '';
  const [a, b] = await Promise.all([digest(presented), digest(secret)]);
  let diff = presented.length === 0 ? 1 : 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
};

const empty = (status: number, headers: Record<string, string> = {}): Response =>
  new Response(null, { status, headers: { 'cache-control': 'no-store', ...headers } });

export const createMetricsHandler = (config: MetricsConfig, ports: MetricsPorts) => {
  const log = config.log ?? (() => undefined);
  return async (req: Request): Promise<Response> => {
    if (!config.enabled) return empty(404);
    if (req.method !== 'GET') return empty(405, { allow: 'GET' });
    const secret = config.token ?? '';
    if (secret.length < MIN_METRICS_TOKEN_LENGTH) {
      log('enabled without a valid token');
      return empty(503);
    }
    if (!(await bearerMatches(req.headers.get('authorization'), secret))) {
      return empty(401, { 'www-authenticate': 'Bearer' });
    }
    let samples: readonly MetricSample[];
    try {
      samples = await ports.readSnapshot();
    } catch (error) {
      log(error instanceof Error ? error.message : 'snapshot read failed');
      return empty(503);
    }
    return new Response(renderExposition(samples), {
      status: 200,
      headers: { 'content-type': EXPOSITION_CONTENT_TYPE, 'cache-control': 'no-store' },
    });
  };
};
