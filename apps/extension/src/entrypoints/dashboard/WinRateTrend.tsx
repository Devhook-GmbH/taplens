import { interpolate } from '@taplens/shared/i18n';
import { useCallback, useId, useState } from 'react';
import type { ExtensionMessages } from '../../locales';
import type { TrendPoint } from './deck-insights';

type Strings = ExtensionMessages['dashboard'];

/** The most recent matches the chart draws (the table lists them all). */
const MAX_POINTS = 40;
/** Drawing size until the chart is measured (and where ResizeObserver is missing). */
const FALLBACK = { w: 320, h: 120 } as const;
const PAD = { x: 10, top: 10, bottom: 14 };

/**
 * A deck's win rate after each finished match (one series ⇒ one hue, lens-400, no legend). 2 px line,
 * 8 px markers with larger hit targets, the 50 % line as a recessive reference. Hover a match to read
 * it; the chart's accessible name is its summary, and the same data is always available as a table.
 *
 * The SVG is drawn at its measured size (1 unit = 1 CSS px): a fixed viewBox under a full-width,
 * fixed-height box is scaled to fit the height, so on a wide card the matches would be squeezed into
 * a ~340 px strip in the middle. Measuring keeps the line full width and markers and labels true size.
 */
export const WinRateTrend = ({
  s,
  points,
  percent,
  formatDate,
}: {
  s: Strings;
  points: readonly TrendPoint[];
  percent: (rate: number | null) => string;
  formatDate: (date: Date) => string;
}) => {
  const headingId = useId();
  const [active, setActive] = useState<number | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>(FALLBACK);
  // Callback ref with cleanup (React 19): the SVG only exists once there is a rated match.
  const measure = useCallback((el: SVGSVGElement | null) => {
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const w = Math.round(entry?.contentRect.width ?? 0);
      const h = Math.round(entry?.contentRect.height ?? 0);
      if (w > 0 && h > 0) setSize((old) => (old.w === w && old.h === h ? old : { w, h }));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const { w: W, h: H } = size;
  const shown = points.slice(-MAX_POINTS);
  const result = (r: TrendPoint['result']) =>
    r === 'win' ? s.resultWin : r === 'loss' ? s.resultLoss : s.resultDraw;
  const describe = (p: TrendPoint) =>
    interpolate(s.trendPoint, {
      date: formatDate(new Date(p.startedAt)),
      result: result(p.result),
      rate: percent(p.rate),
    });
  const rated = shown.filter((p) => p.rate !== null);
  const x = (i: number) =>
    PAD.x + (shown.length <= 1 ? (W - 2 * PAD.x) / 2 : (i * (W - 2 * PAD.x)) / (shown.length - 1));
  const y = (rate: number) => PAD.top + (1 - rate) * (H - PAD.top - PAD.bottom);
  const line = shown
    .flatMap((p, i) => (p.rate === null ? [] : [`${x(i).toFixed(1)},${y(p.rate).toFixed(1)}`]))
    .join(' ');
  const hovered = active === null ? undefined : shown[active];

  return (
    <section aria-labelledby={headingId} className="space-y-2 rounded-2xl bg-ink-900 p-4">
      <h3 id={headingId} className="font-display text-sm font-semibold text-ink-50">
        {s.trendTitle}
      </h3>
      {rated.length === 0 ? (
        <p className="text-sm text-ink-300">{s.trendEmpty}</p>
      ) : (
        <>
          <p className="text-xs text-ink-300">
            {interpolate(s.trendSummary, {
              first: percent(rated[0]?.rate ?? null),
              last: percent(rated.at(-1)?.rate ?? null),
              n: String(points.length),
            })}
          </p>
          <svg
            ref={measure}
            viewBox={`0 0 ${W} ${H}`}
            className="w-full overflow-visible"
            style={{ height: '8rem' }}
            role="img"
            aria-label={interpolate(s.trendSummary, {
              first: percent(rated[0]?.rate ?? null),
              last: percent(rated.at(-1)?.rate ?? null),
              n: String(points.length),
            })}
            onMouseLeave={() => setActive(null)}
          >
            <line
              x1={PAD.x}
              x2={W - PAD.x}
              y1={y(0.5)}
              y2={y(0.5)}
              style={{ stroke: 'var(--color-ink-500)', opacity: 0.5 }}
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <text
              x={W - PAD.x}
              y={y(0.5) - 3}
              textAnchor="end"
              style={{ fill: 'var(--color-ink-300)', fontSize: 8 }}
            >
              50%
            </text>
            {line && (
              <polyline
                points={line}
                fill="none"
                style={{ stroke: 'var(--color-lens-400)' }}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
            {shown.map((p, i) =>
              p.rate === null ? null : (
                // biome-ignore lint/a11y/noStaticElementInteractions: pointer-only readout; keyboard and screen readers get the summary and the table.
                <g key={p.matchId} onMouseEnter={() => setActive(i)}>
                  <circle cx={x(i)} cy={y(p.rate)} r="9" fill="transparent" />
                  <circle
                    cx={x(i)}
                    cy={y(p.rate)}
                    r={active === i ? 5 : 4}
                    style={{ fill: 'var(--color-lens-400)', stroke: 'var(--color-ink-900)' }}
                    strokeWidth="2"
                  />
                </g>
              ),
            )}
          </svg>
          <p aria-hidden="true" className="h-5 font-mono text-xs tabular-nums text-ink-200">
            {hovered ? describe(hovered) : ''}
          </p>
          <details className="text-sm text-ink-300">
            <summary className="inline-flex min-h-11 cursor-pointer items-center">{s.showTable}</summary>
            <table className="mt-2 w-full text-left text-xs">
              <thead className="text-ink-300">
                <tr>
                  <th scope="col" className="py-1 font-medium">
                    {s.colDate}
                  </th>
                  <th scope="col" className="py-1 font-medium">
                    {s.colResult}
                  </th>
                  <th scope="col" className="py-1 text-right font-medium">
                    {s.colWinRate}
                  </th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums text-ink-200">
                {[...points].reverse().map((p) => (
                  <tr key={p.matchId} className="border-t border-ink-50/5">
                    <td className="py-1 font-sans">{formatDate(new Date(p.startedAt))}</td>
                    <td className="py-1 font-sans">{result(p.result)}</td>
                    <td className="py-1 text-right">{percent(p.rate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
};
