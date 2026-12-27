import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACTIVE_WINDOWS, BUSINESS_VALUE_NAMES, JOB_NAME, METRIC_FAMILIES } from './catalogue.ts';
import { escapeLabelValue, type MetricSample, parseSnapshotRows, renderExposition } from './exposition.ts';

const sample = (metric: string, labels: Record<string, string>, value: number): MetricSample => ({
  metric,
  labels,
  value,
});

describe('renderExposition', () => {
  it('renders HELP, TYPE and samples in catalogue order, label sets sorted', () => {
    const text = renderExposition([
      sample('business_users_active', { window: '7d' }, 4),
      sample('business_users', {}, 10),
      sample('business_users_active', { window: '1d' }, 2),
    ]);
    expect(text).toBe(
      [
        `# HELP business_users ${METRIC_FAMILIES.business_users.help}`,
        '# TYPE business_users gauge',
        'business_users 10',
        `# HELP business_users_active ${METRIC_FAMILIES.business_users_active.help}`,
        '# TYPE business_users_active gauge',
        'business_users_active{window="1d"} 2',
        'business_users_active{window="7d"} 4',
        '',
      ].join('\n'),
    );
  });

  it('renders labels in catalogue order', () => {
    const text = renderExposition([sample('business_value', { unit: 'count', name: 'synced_matches' }, 3)]);
    expect(text).toContain('business_value{name="synced_matches",unit="count"} 3\n');
  });

  it('escapes backslashes, quotes and newlines (a second line of defence behind the allow-lists)', () => {
    expect(escapeLabelValue('a"b\\c\nd')).toBe('a\\"b\\\\c\\nd');
  });

  it('drops label values outside the allow-lists: no identifying or high-cardinality value gets through', () => {
    const text = renderExposition([
      sample('business_users_active', { window: 'person@example.test' }, 1),
      sample('business_users_active', { window: '2d' }, 1),
      sample('business_value', { name: 'person@example.test', unit: 'count' }, 1),
      sample('business_value', { name: 'synced_matches', unit: 'bytes' }, 1),
      sample('business_value', { name: 'quote"and\\backslash', unit: 'count' }, 1),
      sample('job_last_success_timestamp_seconds', { job: 'person@example.test' }, 1),
      sample('job_last_success_timestamp_seconds', { job: 'Refresh Ops Metrics' }, 1),
      sample('job_last_success_timestamp_seconds', { job: `a${'b'.repeat(63)}` }, 1),
    ]);
    expect(text).toBe('');
  });

  it('keeps every allowed value: each window, each documented indicator, pg_cron job names', () => {
    const text = renderExposition([
      ...ACTIVE_WINDOWS.map((window) => sample('business_users_active', { window }, 1)),
      ...BUSINESS_VALUE_NAMES.map((name) => sample('business_value', { name, unit: 'count' }, 1)),
      sample('job_last_success_timestamp_seconds', { job: 'purge-expired-sideboard-events' }, 1),
    ]);
    expect(text.match(/^business_users_active\{/gm)).toHaveLength(ACTIVE_WINDOWS.length);
    expect(text.match(/^business_value\{/gm)).toHaveLength(BUSINESS_VALUE_NAMES.length);
    expect(text).toContain('job_last_success_timestamp_seconds{job="purge-expired-sideboard-events"} 1\n');
  });

  it('drops unknown metrics, unexpected or missing labels, multi-line values and non-numbers', () => {
    const text = renderExposition([
      sample('not_in_catalogue', {}, 1),
      sample('business_users', { window: '1d' }, 1),
      sample('business_users_active', {}, 1),
      sample('business_users_active', { window: 'a\nb' }, 1),
      sample('business_users_active', { window: '' }, 1),
      sample('business_users_active', { window: 'x'.repeat(121) }, 1),
      { metric: 'business_users', labels: {}, value: '1' as unknown as number },
    ]);
    expect(text).toBe('');
  });

  it('keeps the first sample of a duplicate label set', () => {
    const text = renderExposition([sample('business_users', {}, 1), sample('business_users', {}, 2)]);
    expect(text.match(/^business_users /gm)).toHaveLength(1);
    expect(text).toContain('business_users 1\n');
  });

  it('formats special float values the way the exposition format expects', () => {
    const text = renderExposition([
      sample('business_value', { name: 'synced_decks', unit: 'count' }, Number.NaN),
      sample('business_value', { name: 'synced_guides', unit: 'count' }, Number.POSITIVE_INFINITY),
      sample('business_value', { name: 'synced_matches', unit: 'count' }, 1.5e9),
      sample('business_value', { name: 'telemetry_games', unit: 'count' }, Number.NEGATIVE_INFINITY),
    ]);
    expect(text).toContain('name="synced_decks",unit="count"} NaN');
    expect(text).toContain('name="synced_guides",unit="count"} +Inf');
    expect(text).toContain('name="synced_matches",unit="count"} 1500000000');
    expect(text).toContain('name="telemetry_games",unit="count"} -Inf');
  });
});

describe('parseSnapshotRows', () => {
  it('keeps well-formed rows', () => {
    expect(parseSnapshotRows([{ metric: 'business_users', labels: {}, value: 3, extra: true }])).toEqual([
      { metric: 'business_users', labels: {}, value: 3 },
    ]);
  });

  it('drops malformed rows and non-array input', () => {
    expect(parseSnapshotRows(null)).toEqual([]);
    expect(parseSnapshotRows({})).toEqual([]);
    expect(
      parseSnapshotRows([
        null,
        'row',
        { metric: 1, labels: {}, value: 1 },
        { metric: 'm', labels: [], value: 1 },
        { metric: 'm', labels: { a: 1 }, value: 1 },
        { metric: 'm', labels: {}, value: '1' },
      ]),
    ).toEqual([]);
  });
});

// The allow-lists, the SQL that fills the snapshot and the documentation must name the same values:
// a name missing from the catalogue would be silently dropped, one missing from the docs undocumented.
describe('catalogue matches the migrations and the documentation', () => {
  const root = path.resolve(import.meta.dirname, '../../../..');
  const migration = readFileSync(
    path.join(root, 'supabase/migrations/20261227120000_ops_metrics.sql'),
    'utf8',
  );
  const docs = readFileSync(path.join(root, 'docs/metrics-endpoint.md'), 'utf8');

  it('every business_value name and window computed in SQL is allowed, and documented', () => {
    const sqlNames = [...migration.matchAll(/^\s*\('([a-z0-9_]+)',/gm)].map((m) => m[1]);
    expect([...sqlNames].sort()).toEqual([...BUSINESS_VALUE_NAMES].sort());
    for (const name of BUSINESS_VALUE_NAMES) expect(docs).toContain(name);
    const sqlWindows = [...migration.matchAll(/\('(\d+d)', interval/g)].map((m) => m[1]);
    expect(sqlWindows).toEqual([...ACTIVE_WINDOWS]);
  });

  it('every pg_cron job scheduled by a migration fits the job-name pattern', () => {
    const dir = path.join(root, 'supabase/migrations');
    const sql = readdirSync(dir)
      .filter((file) => file.endsWith('.sql'))
      .map((file) => readFileSync(path.join(dir, file), 'utf8'))
      .join('\n');
    const jobs = [...sql.matchAll(/cron\.schedule\(\s*'([^']+)'/g)].map((m) => m[1] ?? '');
    expect(jobs.length).toBeGreaterThan(0);
    for (const job of jobs) expect(job).toMatch(JOB_NAME);
  });
});
