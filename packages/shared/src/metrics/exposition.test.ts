import { describe, expect, it } from 'vitest';
import { METRIC_FAMILIES } from './catalogue.ts';
import { type MetricSample, parseSnapshotRows, renderExposition } from './exposition.ts';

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

  it('renders labels in catalogue order and escapes backslashes and quotes', () => {
    const text = renderExposition([sample('business_value', { unit: 'count', name: 'a"b\\c' }, 3)]);
    expect(text).toContain('business_value{name="a\\"b\\\\c",unit="count"} 3\n');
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
      sample('business_value', { name: 'a', unit: 'count' }, Number.NaN),
      sample('business_value', { name: 'b', unit: 'count' }, Number.POSITIVE_INFINITY),
      sample('business_value', { name: 'c', unit: 'count' }, 1.5e9),
    ]);
    expect(text).toContain('name="a",unit="count"} NaN');
    expect(text).toContain('name="b",unit="count"} +Inf');
    expect(text).toContain('name="c",unit="count"} 1500000000');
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
