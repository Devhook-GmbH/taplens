// Prints the metrics exposition for a fixture snapshot that exercises every family of the catalogue
// and the rows the renderer must drop (outside the catalogue or its label allow-lists). CI pipes it to `promtool check metrics`
// (ci.yml › backend), so a renderer change that breaks the Prometheus text format fails the build.
// Run: deno run --config supabase/functions/deno.json scripts/metrics-exposition-fixture.ts
import { type MetricSample, renderExposition } from '../packages/shared/src/metrics/index.ts';

const now = 1_798_000_000;

const fixture: MetricSample[] = [
  { metric: 'business_users', labels: {}, value: 1234 },
  { metric: 'business_users_active', labels: { window: '1d' }, value: 87 },
  { metric: 'business_users_active', labels: { window: '7d' }, value: 301 },
  { metric: 'business_users_active', labels: { window: '30d' }, value: 702 },
  { metric: 'business_value', labels: { name: 'synced_matches', unit: 'count' }, value: 45_678 },
  { metric: 'business_value', labels: { name: 'bug_reports_open', unit: 'count' }, value: 0 },
  {
    metric: 'job_last_success_timestamp_seconds',
    labels: { job: 'refresh-ops-metrics' },
    value: now - 120.5,
  },
  { metric: 'job_last_success_timestamp_seconds', labels: { job: 'purge-ingest-quota' }, value: now - 3600 },
  { metric: 'business_last_refresh_timestamp_seconds', labels: {}, value: now },
  // Dropped by the renderer: unknown family, unexpected label, values outside the allow-lists.
  { metric: 'unknown_family', labels: {}, value: 1 },
  { metric: 'business_users', labels: { extra: 'x' }, value: 1 },
  { metric: 'business_users_active', labels: { window: 'a\nb' }, value: 1 },
  { metric: 'business_value', labels: { name: 'person@example.test', unit: 'count' }, value: 1 },
  { metric: 'job_last_success_timestamp_seconds', labels: { job: 'quote"and\\backslash' }, value: 1 },
];

const text = renderExposition(fixture);
if (!text.includes('business_last_refresh_timestamp_seconds ')) throw new Error('fixture rendered no data');
if (/example\.test|quote|a\\nb|unknown_family|extra=/.test(text))
  throw new Error('a dropped row was rendered');
await Deno.stdout.write(new TextEncoder().encode(text));
