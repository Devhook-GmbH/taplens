/**
 * The TapLens monitors in Devhook Pulse, declared as code (ADR-0057). `pnpm reconcile` makes the
 * Pulse project match this list: monitors are adopted by name, created when missing, never deleted.
 * Names and targets are rendered from the public site and API URLs (GitHub Variables).
 */
export const PROJECT = 'taplens';

export type MaintenanceGroup = 'web' | 'backend';

interface BaseMonitor {
  readonly name: string;
  readonly tags: readonly string[];
  readonly intervalSeconds: number;
}

export interface HttpMonitor extends BaseMonitor {
  readonly type: 'HTTP';
  readonly target: string;
  readonly httpMethod: 'GET' | 'POST';
  readonly expectedStatusCodes: readonly number[];
  readonly bodyAssertions: readonly { readonly operator: 'contains'; readonly value: string }[];
  readonly timeoutMs: number;
  /** Silenced by the deploy maintenance window of this group (PULSE_<GROUP>_MONITOR_IDS). */
  readonly maintenance?: MaintenanceGroup;
}

export interface SslMonitor extends BaseMonitor {
  readonly type: 'SSL';
  readonly target: string;
  readonly timeoutMs: number;
}

export interface CronMonitor extends BaseMonitor {
  readonly type: 'CRON';
  readonly gracePeriodSeconds: number;
  /** GitHub Secret holding this monitor's ingest URL (a credential, shown once by Pulse). */
  readonly heartbeatSecret: string;
}

export type MonitorSpec = HttpMonitor | SslMonitor | CronMonitor;

export interface MonitorUrls {
  /** Landing origin, e.g. https://<domain> (PUBLIC_SITE_URL). */
  readonly siteUrl: string;
  /** Edge Functions base, e.g. https://<ref>.supabase.co/functions/v1 (WXT_API_BASE_URL). */
  readonly apiBaseUrl: string;
}

const EDGE_TAGS = ['taplens', 'production', 'supabase', 'edge-function'] as const;

/** An Edge Function probed without credentials: the expected refusal proves the function booted. */
const edgeFunction = (
  apiBaseUrl: string,
  fn: string,
  probe: Pick<HttpMonitor, 'httpMethod' | 'expectedStatusCodes' | 'bodyAssertions'>,
  extra: { label?: string; tags?: readonly string[] } = {},
): HttpMonitor => ({
  type: 'HTTP',
  name: `taplens prod · edge fn ${fn}${extra.label ? ` ${extra.label}` : ''}`,
  target: `${apiBaseUrl}/${fn}`,
  ...probe,
  intervalSeconds: 300,
  timeoutMs: 10_000,
  tags: [...EDGE_TAGS, ...(extra.tags ?? [])],
  maintenance: 'backend',
});

export const desiredMonitors = ({ siteUrl, apiBaseUrl }: MonitorUrls): MonitorSpec[] => {
  const site = new URL(siteUrl);
  const host = site.hostname;
  const api = apiBaseUrl.replace(/\/$/, '');
  return [
    {
      type: 'HTTP',
      name: `taplens prod · landing (${host})`,
      target: `${site.origin}/`,
      httpMethod: 'GET',
      expectedStatusCodes: [200],
      bodyAssertions: [{ operator: 'contains', value: '<title>TapLens' }],
      intervalSeconds: 60,
      timeoutMs: 10_000,
      tags: ['taplens', 'production', 'http', 'cloudflare-pages'],
      maintenance: 'web',
    },
    {
      type: 'HTTP',
      name: 'taplens prod · www redirect',
      target: `${site.protocol}//www.${host}/`,
      httpMethod: 'GET',
      expectedStatusCodes: [301],
      bodyAssertions: [],
      intervalSeconds: 300,
      timeoutMs: 10_000,
      tags: ['taplens', 'production', 'http', 'redirect'],
      maintenance: 'web',
    },
    {
      type: 'SSL',
      name: 'taplens prod · TLS certificate + domain',
      target: site.origin,
      intervalSeconds: 3600,
      timeoutMs: 5000,
      tags: ['taplens', 'production', 'tls'],
    },
    edgeFunction(api, 'telemetry-ingest', {
      httpMethod: 'GET',
      expectedStatusCodes: [405],
      bodyAssertions: [{ operator: 'contains', value: 'method_not_allowed' }],
    }),
    // POST, not GET: since ADR-0044 a browser GET is a 303 to the landing's /support page, which
    // says nothing about the function (incident 2026-12-18, 16:55–18:19 UTC). A POST without an
    // extension Origin is refused before any read: 403 origin_not_allowed.
    edgeFunction(api, 'bug-report-ingest', {
      httpMethod: 'POST',
      expectedStatusCodes: [403],
      bodyAssertions: [{ operator: 'contains', value: 'origin_not_allowed' }],
    }),
    // The gateway's JWT check (verify_jwt = true) answers before the function runs.
    edgeFunction(
      api,
      'admin-api',
      { httpMethod: 'GET', expectedStatusCodes: [401], bodyAssertions: [] },
      { label: '(JWT gate)', tags: ['auth'] },
    ),
    // Release-update form endpoint (ADR-0027): anything but a form POST is a bodiless 405 from the
    // function itself (a missing or crashed function answers 404/5xx from the gateway).
    edgeFunction(api, 'updates', { httpMethod: 'GET', expectedStatusCodes: [405], bodyAssertions: [] }),
    // Read-only metrics for an external scraper (ADR-0065, verify_jwt = false): without a token the
    // function itself answers a bodiless 401. A 404 means ENABLE_METRICS_ENDPOINT was switched off,
    // a 503 that the bearer token is missing or too short, a gateway 5xx that the function is down.
    edgeFunction(
      api,
      'metrics',
      { httpMethod: 'GET', expectedStatusCodes: [401], bodyAssertions: [] },
      { label: '(bearer gate)', tags: ['auth'] },
    ),
    {
      type: 'CRON',
      name: 'taplens prod · nightly DB backup (R2, restore-verified)',
      // Daily at 04:47 UTC; GitHub may start a scheduled run late, and the job takes ≤ 30 min.
      intervalSeconds: 86_400,
      gracePeriodSeconds: 7200,
      tags: ['taplens', 'production', 'heartbeat', 'backup'],
      heartbeatSecret: 'PULSE_BACKUP_HEARTBEAT_URL',
    },
    {
      type: 'CRON',
      name: 'taplens prod · GDPR retention purges (pg_cron)',
      intervalSeconds: 86_400,
      gracePeriodSeconds: 7200,
      tags: ['taplens', 'production', 'heartbeat', 'gdpr'],
      heartbeatSecret: 'PULSE_RETENTION_HEARTBEAT_URL',
    },
  ];
};
