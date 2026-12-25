import { type FormatName, formatDisplayName, type Match, ratingSeries } from '@taplens/shared';
import { type Locale, plural } from '@taplens/shared/i18n';
import { useId, useMemo, useState } from 'react';
import { Select } from '../../components/Select';
import type { ExtensionMessages } from '../../locales';

type Strings = ExtensionMessages['dashboard'];
const W = 320;
const H = 120;
const PAD = { x: 10, top: 10, bottom: 14 };

/**
 * The player's own rating as each ranked match started (ADR-0063), one format at a time: one series,
 * one hue (lens-400). Shown only once a ranked match has its rating; the summary is its accessible
 * name. The numbers come from this device only.
 */
export const RatingTrend = ({
  s,
  locale,
  matches,
}: {
  s: Strings;
  locale: Locale;
  matches: readonly Match[];
}) => {
  const headingId = useId();
  const series = useMemo(() => ratingSeries(matches), [matches]);
  const formats = [...series.keys()];
  const [picked, setPicked] = useState<FormatName | null>(null);
  const format = picked && series.has(picked) ? picked : formats[0];
  const points = format ? (series.get(format) ?? []) : [];
  if (!format || points.length === 0) return null;
  const values = points.map((p) => p.rating);
  const [lo, hi] = [Math.min(...values), Math.max(...values)];
  const span = hi - lo || 1;
  const x = (i: number) =>
    PAD.x + (points.length <= 1 ? (W - 2 * PAD.x) / 2 : (i * (W - 2 * PAD.x)) / (points.length - 1));
  const y = (v: number) => PAD.top + (1 - (v - lo) / span) * (H - PAD.top - PAD.bottom);
  const last = points.at(-1);
  const summary = plural(
    locale,
    points.length,
    { one: s.ratingSummaryOne, other: s.ratingSummary },
    {
      format: formatDisplayName(format),
      first: String(Math.round(points[0]?.rating ?? 0)),
      last: String(Math.round(last?.rating ?? 0)),
    },
  );
  return (
    <section aria-labelledby={headingId} className="space-y-2 rounded-2xl bg-ink-900 p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h3 id={headingId} className="font-display text-sm font-semibold text-ink-50">
          {s.ratingTitle}
        </h3>
        {formats.length > 1 && (
          <Select
            label={s.filterFormat}
            value={format}
            options={formats.map((f) => ({ value: f, label: formatDisplayName(f) }))}
            onChange={setPicked}
            className="w-48"
          />
        )}
      </div>
      <p className="text-xs text-ink-300">
        {summary}
        {last?.provisional ? ` ${s.ratingProvisional}` : ''}
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full overflow-visible"
        style={{ height: '8rem' }}
        role="img"
        aria-label={summary}
      >
        <polyline
          points={points.map((p, i) => `${x(i).toFixed(1)},${y(p.rating).toFixed(1)}`).join(' ')}
          fill="none"
          style={{ stroke: 'var(--color-lens-400)' }}
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {points.map((p, i) => (
          <circle
            key={p.startedAt}
            cx={x(i)}
            cy={y(p.rating)}
            r="3"
            style={{ fill: 'var(--color-lens-400)' }}
          />
        ))}
        <text
          x={W - PAD.x}
          y={y(hi) - 3}
          textAnchor="end"
          style={{ fill: 'var(--color-ink-300)', fontSize: 8 }}
        >
          {Math.round(hi)}
        </text>
        <text
          x={W - PAD.x}
          y={y(lo) + 10}
          textAnchor="end"
          style={{ fill: 'var(--color-ink-300)', fontSize: 8 }}
        >
          {Math.round(lo)}
        </text>
      </svg>
    </section>
  );
};
