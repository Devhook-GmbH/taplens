// Metric families the `metrics` Edge Function may expose (ADR-0065). Only rows whose metric is listed
// here, with exactly the labels listed here and label values the catalogue allows, are rendered: the
// database snapshot cannot add a family, a label, a label value or a high-cardinality dimension by
// itself. Every value is an aggregate (counts, timestamps): never an identifier, an address, a name or
// anything that points to one person.

export type MetricType = 'gauge';

/** Allowed values of one label: a closed list, or a pattern for names the migrations define (pg_cron jobs). */
export type LabelRule = readonly string[] | RegExp;

export interface MetricFamily {
  readonly type: MetricType;
  readonly help: string;
  /** Labels every sample of the family must carry, and no others, in rendering order, with their allowed values. */
  readonly labels: Readonly<Record<string, LabelRule>>;
}

/** Windows of business_users_active (refresh_ops_metrics()). */
export const ACTIVE_WINDOWS = ['1d', '7d', '30d'] as const;

/** Indicator names of business_value, as documented in docs/metrics-endpoint.md and computed by refresh_ops_metrics(). */
export const BUSINESS_VALUE_NAMES = [
  'accounts_signed_in_7d',
  'accounts_signed_in_30d',
  'accounts_created_1d',
  'accounts_created_7d',
  'synced_matches',
  'synced_decks',
  'synced_guides',
  'telemetry_games',
  'telemetry_games_current_week',
  'bug_reports_open',
  'update_subscriptions_confirmed',
  'ingest_quota_sideboard_events_current_hour',
  'ingest_quota_bug_reports_current_hour',
] as const;

/**
 * pg_cron job names (kebab-case, set by migrations, e.g. `refresh-ops-metrics`). A pattern rather than a
 * list, so a job added by a later migration keeps its freshness series; it admits no address, space,
 * dot or quote, and no long value.
 */
export const JOB_NAME = /^[a-z][a-z0-9-]{0,62}$/;

export const METRIC_FAMILIES = {
  business_users: {
    type: 'gauge',
    help: 'Accounts that exist (not deleted).',
    labels: {},
  },
  business_users_active: {
    type: 'gauge',
    help: 'Accounts that synced matches, decks or guides within the window.',
    labels: { window: ACTIVE_WINDOWS },
  },
  business_value: {
    type: 'gauge',
    help: 'Aggregate product indicators, one series per documented name (docs/metrics-endpoint.md).',
    labels: { name: BUSINESS_VALUE_NAMES, unit: ['count'] },
  },
  job_last_success_timestamp_seconds: {
    type: 'gauge',
    help: 'End of the last successful run of each scheduled database job (Unix seconds).',
    labels: { job: JOB_NAME },
  },
  business_last_refresh_timestamp_seconds: {
    type: 'gauge',
    help: 'When the database last recomputed this snapshot (Unix seconds).',
    labels: {},
  },
} as const satisfies Record<string, MetricFamily>;

export type MetricName = keyof typeof METRIC_FAMILIES;
