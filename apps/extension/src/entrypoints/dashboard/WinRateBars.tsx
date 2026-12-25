import type { Record as WinRecord } from '@taplens/shared';
import { interpolate, type Locale, plural } from '@taplens/shared/i18n';
import { useId } from 'react';
import type { ExtensionMessages } from '../../locales';

type Strings = ExtensionMessages['dashboard'];
export interface WinRateRow {
  readonly key: string;
  readonly name: string;
  readonly record: WinRecord;
}

const MAX_BARS = 20;
const played = (r: WinRecord) => r.wins + r.losses + r.draws;

/**
 * Win rate per category: one series ⇒ one hue (lens-600, validated against the ink-900 surface),
 * no legend. Horizontal bars ≤ 20 px thick, square at the baseline, 4 px rounded data end; value
 * and sample size at the tip in text tokens. Each bar is focusable with a full accessible name and
 * a hover/focus tooltip (record); the same data is always available as a table.
 */
export const WinRateBars = ({
  title,
  rows,
  strings,
  locale,
  percent,
}: {
  title: string;
  rows: readonly WinRateRow[];
  strings: Strings;
  locale: Locale;
  percent: (rate: number | null) => string;
}) => {
  const headingId = useId();
  const shown = [...rows].sort((a, b) => played(b.record) - played(a.record)).slice(0, MAX_BARS);
  const record = (r: WinRecord) =>
    interpolate(strings.record, { wins: String(r.wins), losses: String(r.losses), draws: String(r.draws) });

  return (
    <section aria-labelledby={headingId} className="space-y-3 rounded-2xl bg-ink-900 p-4">
      <h2 id={headingId} className="font-display text-base font-semibold text-ink-50">
        {title}
      </h2>
      {shown.length === 0 ? (
        <p className="text-sm text-ink-300">{strings.noData}</p>
      ) : (
        <>
          <ul className="space-y-2">
            {shown.map((row) => {
              const rate = row.record.winRate;
              const label = plural(
                locale,
                played(row.record),
                { one: strings.barLabelOne, other: strings.barLabel },
                { name: row.name, rate: percent(rate), record: record(row.record) },
              );
              return (
                <li
                  key={row.key}
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: each mark must be reachable by keyboard to reveal its tooltip.
                  tabIndex={0}
                  aria-label={label}
                  className="group relative grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-3 rounded-lg outline-offset-2 focus-visible:outline-2 focus-visible:outline-lens-400"
                >
                  <span className="truncate text-sm text-ink-200" aria-hidden="true">
                    {row.name}
                  </span>
                  <span className="flex items-center gap-2" aria-hidden="true">
                    <span className="relative h-5 flex-1">
                      <span
                        className="absolute inset-y-0 left-0 rounded-r-[4px] bg-lens-600"
                        style={{ width: `${Math.round((rate ?? 0) * 100)}%` }}
                      />
                    </span>
                    <span className="w-24 shrink-0 text-right font-mono text-xs tabular-nums text-ink-200">
                      {percent(rate)} · {played(row.record)}
                    </span>
                  </span>
                  <span
                    role="tooltip"
                    className="pointer-events-none absolute right-0 -top-8 z-10 hidden rounded-lg border border-ink-50/10 bg-ink-950 px-2 py-1 font-mono text-xs text-ink-100 shadow-float group-hover:block group-focus-visible:block"
                  >
                    {record(row.record)}
                  </span>
                </li>
              );
            })}
          </ul>
          <details className="text-sm text-ink-300">
            <summary className="inline-flex min-h-11 cursor-pointer items-center">
              {strings.showTable}
            </summary>
            <table className="mt-2 w-full text-left text-xs">
              <thead className="text-ink-300">
                <tr>
                  <th scope="col" className="py-1 font-medium">
                    {strings.colName}
                  </th>
                  <th scope="col" className="py-1 text-right font-medium">
                    {strings.colWinRate}
                  </th>
                  <th scope="col" className="py-1 text-right font-medium">
                    {strings.colRecord}
                  </th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums text-ink-200">
                {[...rows]
                  .sort((a, b) => played(b.record) - played(a.record))
                  .map((row) => (
                    <tr key={row.key} className="border-t border-ink-50/5">
                      <th scope="row" className="py-1 font-sans font-normal">
                        {row.name}
                      </th>
                      <td className="py-1 text-right">{percent(row.record.winRate)}</td>
                      <td className="py-1 text-right">{record(row.record)}</td>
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
