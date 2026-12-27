// Metric families the `metrics` Edge Function may expose (ADR-0065). Only rows whose metric is listed
// here, with exactly the labels listed here, are rendered: the database snapshot cannot add a family,
// a label or a high-cardinality dimension by itself. Every value is an aggregate (counts, timestamps):
// never an identifier, an address, a name or anything that points to one person.

export type MetricType = 'gauge';

export interface MetricFamily {
  readonly type: MetricType;
  readonly help: string;
  /** Label names every sample of the family must carry, and no others. */
  readonly labels: readonly string[];
}

export const METRIC_FAMILIES = {
  business_users: {
    type: 'gauge',
    help: 'Accounts that exist (not deleted).',
    labels: [],
  },
  business_users_active: {
    type: 'gauge',
    help: 'Accounts that synced matches, decks or guides within the window.',
    labels: ['window'],
  },
  business_value: {
    type: 'gauge',
    help: 'Aggregate product indicators, one series per documented name (docs/metrics-endpoint.md).',
    labels: ['name', 'unit'],
  },
  job_last_success_timestamp_seconds: {
    type: 'gauge',
    help: 'End of the last successful run of each scheduled database job (Unix seconds).',
    labels: ['job'],
  },
  business_last_refresh_timestamp_seconds: {
    type: 'gauge',
    help: 'When the database last recomputed this snapshot (Unix seconds).',
    labels: [],
  },
} as const satisfies Record<string, MetricFamily>;

export type MetricName = keyof typeof METRIC_FAMILIES;
