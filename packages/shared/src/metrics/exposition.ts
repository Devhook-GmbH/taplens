// Prometheus text exposition format 0.0.4 for the metrics snapshot (ADR-0065). Pure: rows in, text out.
import { METRIC_FAMILIES, type MetricName } from './catalogue.ts';

export const EXPOSITION_CONTENT_TYPE = 'text/plain; version=0.0.4; charset=utf-8';

/** One row of the database snapshot (public.ops_metric_values). */
export interface MetricSample {
  readonly metric: string;
  readonly labels: Readonly<Record<string, string>>;
  readonly value: number;
}

const LABEL_NAME = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const MAX_LABEL_VALUE = 120;

const escapeLabelValue = (value: string): string =>
  value.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', '\\n');

const formatValue = (value: number): string => {
  if (Number.isNaN(value)) return 'NaN';
  if (value === Number.POSITIVE_INFINITY) return '+Inf';
  if (value === Number.NEGATIVE_INFINITY) return '-Inf';
  return String(value);
};

/** True when the sample carries exactly the family's labels, each with a short single-line value. */
const fitsFamily = (sample: MetricSample, name: MetricName): boolean => {
  const expected: readonly string[] = METRIC_FAMILIES[name].labels;
  const keys = Object.keys(sample.labels);
  if (keys.length !== expected.length) return false;
  return expected.every((label) => {
    const value = sample.labels[label];
    return (
      LABEL_NAME.test(label) &&
      typeof value === 'string' &&
      value.length > 0 &&
      value.length <= MAX_LABEL_VALUE &&
      !/[\r\n]/.test(value)
    );
  });
};

const labelSet = (sample: MetricSample, name: MetricName): string => {
  const labels: readonly string[] = METRIC_FAMILIES[name].labels;
  if (labels.length === 0) return '';
  return `{${labels.map((label) => `${label}="${escapeLabelValue(sample.labels[label] ?? '')}"`).join(',')}}`;
};

/**
 * Renders the catalogue's families in catalogue order, samples sorted by label set. Rows for unknown
 * metrics, with unexpected labels or with a non-numeric value are dropped (never rendered), and so are
 * duplicate label sets: the exposition stays valid whatever the snapshot holds.
 */
export const renderExposition = (samples: readonly MetricSample[]): string => {
  const lines: string[] = [];
  for (const name of Object.keys(METRIC_FAMILIES) as MetricName[]) {
    const family = METRIC_FAMILIES[name];
    const rendered = new Map<string, string>();
    for (const sample of samples) {
      if (sample.metric !== name) continue;
      if (typeof sample.value !== 'number' || !fitsFamily(sample, name)) continue;
      const set = labelSet(sample, name);
      if (!rendered.has(set)) rendered.set(set, `${name}${set} ${formatValue(sample.value)}`);
    }
    if (rendered.size === 0) continue;
    lines.push(`# HELP ${name} ${family.help}`, `# TYPE ${name} ${family.type}`);
    lines.push(...[...rendered.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, l]) => l));
  }
  return lines.length === 0 ? '' : `${lines.join('\n')}\n`;
};

/** Keeps only well-formed snapshot rows (PostgREST JSON); anything else is dropped, never trusted. */
export const parseSnapshotRows = (rows: unknown): MetricSample[] => {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row): MetricSample[] => {
    if (typeof row !== 'object' || row === null) return [];
    const { metric, labels, value } = row as Record<string, unknown>;
    if (typeof metric !== 'string' || typeof value !== 'number') return [];
    if (typeof labels !== 'object' || labels === null || Array.isArray(labels)) return [];
    const entries = Object.entries(labels as Record<string, unknown>);
    if (!entries.every(([, v]) => typeof v === 'string')) return [];
    return [{ metric, labels: Object.fromEntries(entries) as Record<string, string>, value }];
  });
};
