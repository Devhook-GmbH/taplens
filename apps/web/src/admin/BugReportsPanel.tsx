import type { BugReport, BugReportFilter, BugReportStatus } from '@taplens/shared';
import { interpolate } from '@taplens/shared/i18n';
import { useCallback, useId, useState } from 'react';
import type { AdminApi } from './admin-api';
import type { Formatters } from './format';
import type { AdminStrings } from './i18n';
import { Button, LoadError, Notice } from './ui';
import { type AuthFailureHandler, isAuthFailure, useApi } from './use-api';

interface Props {
  readonly api: AdminApi;
  readonly strings: AdminStrings;
  readonly fmt: Formatters;
  readonly onAuthFailure: AuthFailureHandler;
  /** Called after a report changed status (the overview counters refresh). */
  readonly onChanged: () => void;
}

const matches = (filter: BugReportFilter, status: BugReportStatus) => filter === 'all' || filter === status;

const StatusBadge = ({ status, strings }: { status: BugReportStatus; strings: AdminStrings }) =>
  status === 'open' ? (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-warn-400/10 px-2.5 py-0.5 text-xs text-warn-400">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-warn-400" />
      {strings.statusOpen}
    </span>
  ) : (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-lens-400/10 px-2.5 py-0.5 text-xs text-lens-300">
      <svg viewBox="0 0 16 16" className="size-3" aria-hidden="true">
        <path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
      {strings.statusResolved}
    </span>
  );

const ReportItem = ({
  report,
  strings,
  fmt,
  onSetStatus,
}: {
  report: BugReport;
  strings: AdminStrings;
  fmt: Formatters;
  onSetStatus: (status: BugReportStatus) => Promise<boolean>;
}) => {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const { snapshot } = report;
  const next: BugReportStatus = report.status === 'open' ? 'resolved' : 'open';

  const toggle = async () => {
    setPending(true);
    setFailed(false);
    const ok = await onSetStatus(next);
    setPending(false);
    setFailed(!ok);
  };

  return (
    <li>
      <details className="group rounded-2xl border border-white/6 bg-ink-900 open:border-white/12">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 p-4 [&::-webkit-details-marker]:hidden">
          <StatusBadge status={report.status} strings={strings} />
          <span className="font-mono text-xs text-ink-300 tabular-nums">
            {fmt.dateTime(report.createdAt)}
          </span>
          <span className="text-xs text-ink-400">
            {snapshot ? `v${snapshot.extensionVersion} · ${snapshot.browser}` : '—'}
          </span>
          <span className="min-w-0 flex-1 basis-full truncate text-sm text-ink-100 sm:basis-auto">
            {report.description ?? strings.noDescription}
          </span>
          <svg
            viewBox="0 0 16 16"
            aria-hidden="true"
            className="size-4 text-ink-400 transition-transform duration-300 ease-lens group-open:rotate-180"
          >
            <path
              d="m4 6 4 4 4-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
          </svg>
        </summary>

        <div className="space-y-4 border-t border-white/6 p-4">
          {report.description && (
            <p className="text-sm leading-relaxed whitespace-pre-wrap text-ink-100">{report.description}</p>
          )}
          {report.resolvedAt && (
            <p className="text-xs text-ink-400">
              {strings.resolvedAt} {fmt.dateTime(report.resolvedAt)}
            </p>
          )}

          {snapshot ? (
            <>
              <h4 className="text-xs font-medium tracking-wide text-ink-300 uppercase">
                {strings.snapshotTitle}
              </h4>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
                {(
                  [
                    [strings.extensionVersion, snapshot.extensionVersion],
                    [
                      strings.browser,
                      `${snapshot.browser}${snapshot.browserMajorVersion === undefined ? '' : ` ${snapshot.browserMajorVersion}`}`,
                    ],
                    [strings.contractVersion, snapshot.contractVersion],
                    [strings.overlayCollapsed, snapshot.overlayCollapsed ? strings.yes : strings.no],
                    [strings.matchesStored, fmt.number(snapshot.matchesStored)],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-ink-400">{label}</dt>
                    <dd className="font-mono text-ink-100 tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              {snapshot.events.length > 0 && (
                <section
                  aria-label={interpolate(strings.eventsTitle, { n: fmt.number(snapshot.events.length) })}
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: WCAG 2.1.1: scrollable region must be keyboard-scrollable (axe scrollable-region-focusable).
                  tabIndex={0}
                  className="overflow-x-auto rounded-lg focus-visible:outline-2 focus-visible:outline-lens-400"
                >
                  <table className="w-full text-left text-xs">
                    <caption className="pb-2 text-left text-ink-300">
                      {interpolate(strings.eventsTitle, { n: fmt.number(snapshot.events.length) })}
                    </caption>
                    <thead className="text-ink-400">
                      <tr>
                        <th scope="col" className="py-1 pr-3 font-normal">
                          {strings.eventTime}
                        </th>
                        <th scope="col" className="py-1 pr-3 font-normal">
                          {strings.eventLevel}
                        </th>
                        <th scope="col" className="py-1 pr-3 font-normal">
                          {strings.eventCode}
                        </th>
                        <th scope="col" className="py-1 font-normal">
                          {strings.eventMessage}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="font-mono text-ink-200">
                      {snapshot.events.map((event, index) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: immutable, ordered evidence list.
                        <tr key={index} className="border-t border-white/5 align-top">
                          <td className="py-1 pr-3 whitespace-nowrap tabular-nums">{fmt.time(event.ts)}</td>
                          <td className={`py-1 pr-3 ${event.level === 'error' ? 'text-flare-400' : ''}`}>
                            {event.level}
                          </td>
                          <td className="py-1 pr-3 whitespace-nowrap">{event.code}</td>
                          <td className="py-1 break-all">{event.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}
              <details>
                <summary className="cursor-pointer text-xs text-ink-300 hover:text-ink-100">
                  {strings.rawJson}
                </summary>
                <pre className="mt-2 max-h-72 overflow-auto rounded-xl bg-ink-950 p-3 font-mono text-[0.6875rem] text-ink-200">
                  {JSON.stringify(snapshot, null, 2)}
                </pre>
              </details>
            </>
          ) : (
            <Notice>{strings.invalidSnapshot}</Notice>
          )}

          {failed && <Notice>{strings.updateFailed}</Notice>}
          <Button
            variant={report.status === 'open' ? 'primary' : 'secondary'}
            onClick={() => void toggle()}
            disabled={pending}
          >
            {pending ? strings.updating : report.status === 'open' ? strings.markResolved : strings.reopen}
          </Button>
        </div>
      </details>
    </li>
  );
};

export const BugReportsPanel = ({ api, strings, fmt, onAuthFailure, onChanged }: Props) => {
  const [filter, setFilter] = useState<BugReportFilter>('open');
  const request = useCallback(() => api.listBugReports(filter), [api, filter]);
  const { state, setState, retry } = useApi(request, onAuthFailure);
  const filterName = useId();

  const setStatus = async (id: string, status: BugReportStatus): Promise<boolean> => {
    const result = await api.setBugReportStatus(id, status);
    if (!result.ok) {
      if (isAuthFailure(result.reason)) onAuthFailure(result.reason);
      return false;
    }
    setState((current) =>
      current.status === 'ready'
        ? {
            status: 'ready',
            data: {
              ...current.data,
              // Leave the current view when the report no longer matches the filter.
              reports: current.data.reports.flatMap((r) =>
                r.id !== id ? [r] : matches(filter, result.data.status) ? [result.data] : [],
              ),
            },
          }
        : current,
    );
    onChanged();
    return true;
  };

  const filters: ReadonlyArray<readonly [BugReportFilter, string]> = [
    ['open', strings.filterOpen],
    ['resolved', strings.filterResolved],
    ['all', strings.filterAll],
  ];

  return (
    <section aria-labelledby="reports-title" aria-busy={state.status === 'loading'} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="reports-title" className="font-display text-2xl font-semibold tracking-tight text-ink-50">
          {strings.reportsTitle}
        </h2>
        <fieldset className="flex items-center gap-1 rounded-full border border-white/8 bg-ink-900 p-1">
          <legend className="sr-only">{strings.filterLabel}</legend>
          {filters.map(([value, label]) => (
            <label
              key={value}
              className="cursor-pointer rounded-full px-3 py-1 text-sm text-ink-300 transition duration-300 ease-lens has-checked:bg-ink-700 has-checked:text-ink-50 has-focus-visible:outline-2 has-focus-visible:outline-lens-400"
            >
              <input
                type="radio"
                name={filterName}
                value={value}
                checked={filter === value}
                onChange={() => setFilter(value)}
                className="sr-only"
              />
              {label}
            </label>
          ))}
        </fieldset>
      </div>

      {state.status === 'loading' && <p className="text-sm text-ink-300">{strings.loading}</p>}
      {state.status === 'error' && (
        <LoadError message={strings.loadError} retry={strings.retry} onRetry={retry} />
      )}
      {state.status === 'ready' && (
        <>
          {state.data.skipped > 0 && (
            <Notice tone="info">{interpolate(strings.skipped, { n: fmt.number(state.data.skipped) })}</Notice>
          )}
          {state.data.reports.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-sm text-ink-300">
              {strings.noReports}
            </p>
          ) : (
            <ul className="space-y-2">
              {state.data.reports.map((report) => (
                <ReportItem
                  key={report.id}
                  report={report}
                  strings={strings}
                  fmt={fmt}
                  onSetStatus={(status) => setStatus(report.id, status)}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
};
