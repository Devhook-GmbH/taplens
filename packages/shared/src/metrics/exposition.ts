// Prometheus text exposition format 0.0.4 for the metrics snapshot (ADR-0065). Pure: rows in, text out.
import { type LabelRule, METRIC_FAMILIES, type MetricName } from './catalogue.ts';

export const EXPOSITION_CONTENT_TYPE = 'text/plain; version=0.0.4; charset=utf-8';

/** One row of the database snapshot (public.ops_metric_values). */
export interface MetricSample {
  readonly metric: string;
  readonly labels: Readonly<Record<string, string>>;
  readonly value: number;
}

const LABEL_NAME = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

/** Exposition-format escaping; the catalogue's allowed values never need it, kept as a second line of defence. */
export const escapeLabelValue = (value: string): string =>
  value.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', '\\n');

const formatValue = (value: number): string => {
  if (Number.isNaN(value)) return 'NaN';
  if (value === Number.POSITIVE_INFINITY) return '+Inf';
  if (value === Number.NEGATIVE_INFINITY) return '-Inf';
  return String(value);
};

const allows = (rule: LabelRule, value: string): boolean =>
  rule instanceof RegExp ? rule.test(value) : rule.includes(value);

/** True when the sample carries exactly the family's labels, each with a value the catalogue allows. */
const fitsFamily = (sample: MetricSample, name: MetricName): boolean => {
  const rules: Readonly<Record<string, LabelRule>> = METRIC_FAMILIES[name].labels;
  const expected = Object.keys(rules);
  if (Object.keys(sample.labels).length !== expected.length) return false;
  return expected.every((label) => {
    const value = sample.labels[label];
    const rule = rules[label];
    return LABEL_NAME.test(label) && typeof value === 'string' && rule !== undefined && allows(rule, value);
  });
};

const labelSet = (sample: MetricSample, name: MetricName): string => {
  const labels = Object.keys(METRIC_FAMILIES[name].labels);
  if (labels.length === 0) return '';
  return `{${labels.map((label) => `${label}="${escapeLabelValue(sample.labels[label] ?? '')}"`).join(',')}}`;
};

/**
 * Renders the catalogue's families in catalogue order, samples sorted by label set. Rows for unknown
 * metrics, with unexpected labels, label values outside the catalogue's allow-lists or a non-numeric
 * value are dropped (never rendered), and so are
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
