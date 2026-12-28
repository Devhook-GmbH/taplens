// Read-only metrics for an external Prometheus-compatible scraper (Supabase Edge Function, Deno;
// ADR-0065). Off unless METRICS_ENDPOINT_ENABLED is "true"; then a dedicated bearer token
// (METRICS_BEARER_TOKEN) is required. The values are aggregates precomputed by pg_cron into
// public.ops_metric_values: a scrape never runs a heavy query. All the logic (auth, rendering,
// validation) lives in packages/shared/src/metrics and is unit-tested there; this file only wires the
// runtime: env and the database read.
import { createClient } from '@supabase/supabase-js';
import { createMetricsHandler, parseSnapshotRows } from '../../../packages/shared/src/metrics/index.ts';

const env = (name: string): string | undefined => Deno.env.get(name) || undefined;

const handle = createMetricsHandler(
  {
    enabled: env('METRICS_ENDPOINT_ENABLED') === 'true',
    token: env('METRICS_BEARER_TOKEN'),
    // Error codes only: never a token, a header or a body (secrets-and-configuration rule).
    log: (event) => console.error(`metrics: ${event}`),
  },
  {
    async readSnapshot() {
      const url = env('SUPABASE_URL');
      const key = env('SUPABASE_SERVICE_ROLE_KEY');
      // Names only, never values.
      if (!url || !key) throw new Error('missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
      const db = createClient(url, key, { auth: { persistSession: false } });
      const { data, error } = await db.from('ops_metric_values').select('metric, labels, value');
      if (error) throw new Error(`snapshot read failed (${error.code})`);
      return parseSnapshotRows(data);
    },
  },
);

Deno.serve(handle);
