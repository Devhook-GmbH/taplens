import { interpolate } from '@taplens/shared/i18n';
import { useCallback } from 'react';
import type { AdminApi } from './admin-api';
import type { Formatters } from './format';
import type { AdminStrings } from './i18n';
import { BarList, LoadError, StatTile } from './ui';
import { type AuthFailureHandler, useApi } from './use-api';

interface Props {
  readonly api: AdminApi;
  readonly strings: AdminStrings;
  readonly fmt: Formatters;
  /** Bumped by the bug-report panel after a triage action, so counters stay truthful. */
  readonly refreshKey: number;
  readonly onAuthFailure: AuthFailureHandler;
}

export const OverviewPanel = ({ api, strings, fmt, refreshKey, onAuthFailure }: Props) => {
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey intentionally re-creates the request.
  const request = useCallback(() => api.overview(), [api, refreshKey]);
  const { state, retry } = useApi(request, onAuthFailure);

  return (
    <section aria-labelledby="overview-title" aria-busy={state.status === 'loading'} className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="overview-title" className="font-display text-2xl font-semibold tracking-tight text-ink-50">
          {strings.overviewTitle}
        </h2>
        {state.status === 'ready' && (
          <p className="text-xs text-ink-400">
            {interpolate(strings.updatedAt, { when: fmt.dateTime(state.data.generatedAt) })}
          </p>
        )}
      </div>

      {state.status === 'loading' && <p className="text-sm text-ink-300">{strings.loading}</p>}
      {state.status === 'error' && (
        <LoadError message={strings.loadError} retry={strings.retry} onRetry={retry} />
      )}
      {state.status === 'ready' && (
        <>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <StatTile
              label={strings.accountsActive7d}
              value={fmt.number(state.data.accounts.active7d)}
              hint={`${interpolate(strings.accountsActive30d, { n: fmt.number(state.data.accounts.active30d) })} · ${interpolate(strings.accountsTotal, { n: fmt.number(state.data.accounts.total) })}`}
            />
            <StatTile
              label={strings.activePro}
              value={fmt.number(state.data.plans.activePro)}
              hint={interpolate(strings.activeProHint, {
                monthly: fmt.number(state.data.plans.proMonthly),
                lifetime: fmt.number(state.data.plans.proLifetime),
              })}
            />
            <StatTile
              label={strings.conversion}
              value={fmt.percent(state.data.conversionRate)}
              hint={strings.conversionHint}
              accent
            />
            <StatTile
              label={strings.telemetryGames}
              value={fmt.number(state.data.matches.telemetryGames)}
              hint={strings.telemetryGamesHint}
            />
            <StatTile label={strings.syncedMatches} value={fmt.number(state.data.matches.syncedMatches)} />
          </dl>
          <p className="text-xs text-ink-400">{strings.anonymousNote}</p>
          <div className="grid gap-3 lg:grid-cols-3">
            <BarList
              title={strings.archetypesTitle}
              empty={strings.noData}
              items={state.data.archetypes.map((a) => ({
                key: a.archetypeId,
                label: a.archetypeId,
                value: a.games,
                display: fmt.number(a.games),
                detail: interpolate(strings.archetypeDetail, {
                  games: fmt.number(a.games),
                  wins: fmt.number(a.wins),
                }),
              }))}
            />
            <BarList
              title={strings.weeksTitle}
              empty={strings.noData}
              items={state.data.sideboardWeeks.map((w) => ({
                key: w.isoWeek,
                label: w.isoWeek,
                value: w.events,
                display: fmt.number(w.events),
              }))}
            />
            <BarList
              title={strings.cardsTitle}
              empty={strings.noData}
              items={state.data.topSideInCards.map((c) => ({
                key: c.name,
                label: c.name,
                value: c.copies,
                display: fmt.number(c.copies),
                detail: interpolate(strings.copies, { n: fmt.number(c.copies) }),
              }))}
            />
          </div>
        </>
      )}
    </section>
  );
};
