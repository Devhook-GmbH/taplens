import { type MaintenanceGroup, type MonitorSpec, PROJECT } from './monitors.ts';

/** A monitor already in the Pulse project (from list_monitors). */
export interface ExistingMonitor {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly paused: boolean;
}

export type Action =
  | { readonly kind: 'create'; readonly spec: MonitorSpec; readonly paused: boolean }
  | { readonly kind: 'update'; readonly id: string; readonly spec: MonitorSpec; readonly paused: boolean };

export interface Plan {
  readonly actions: readonly Action[];
  /** In the project but not declared: reported, never deleted (a human decides). */
  readonly unmanaged: readonly ExistingMonitor[];
  /** Names the reconciler refuses to touch (duplicates, type changes): the run fails. */
  readonly conflicts: readonly string[];
}

export interface PlanOptions {
  /** The nightly DB job is on (ENABLE_DB_BACKUP): its heartbeat monitors may page. */
  readonly heartbeatsActive: boolean;
}

/** Heartbeats of a job that is not switched on stay paused: a missing ping would page for nothing. */
export const desiredPaused = (spec: MonitorSpec, { heartbeatsActive }: PlanOptions): boolean =>
  spec.type === 'CRON' && !heartbeatsActive;

export const planReconcile = (
  desired: readonly MonitorSpec[],
  existing: readonly ExistingMonitor[],
  options: PlanOptions,
): Plan => {
  const byName = new Map<string, ExistingMonitor[]>();
  for (const monitor of existing) byName.set(monitor.name, [...(byName.get(monitor.name) ?? []), monitor]);

  const actions: Action[] = [];
  const conflicts: string[] = [];
  const seen = new Set<string>();
  for (const spec of desired) {
    if (seen.has(spec.name)) {
      conflicts.push(`"${spec.name}" is declared twice`);
      continue;
    }
    seen.add(spec.name);
    const paused = desiredPaused(spec, options);
    const matches = byName.get(spec.name) ?? [];
    const [match] = matches;
    if (!match) {
      actions.push({ kind: 'create', spec, paused });
    } else if (matches.length > 1) {
      conflicts.push(`"${spec.name}" exists ${matches.length} times in Pulse: keep one`);
    } else if (match.type !== spec.type) {
      conflicts.push(
        `"${spec.name}" is ${match.type} in Pulse but declared ${spec.type}: recreate it by hand`,
      );
    } else {
      actions.push({ kind: 'update', id: match.id, spec, paused });
    }
  }
  const unmanaged = existing.filter((m) => !seen.has(m.name));
  return { actions, unmanaged, conflicts };
};

/** Fields both create_monitor and update_monitor take, per monitor type. */
const specFields = (spec: MonitorSpec): Record<string, unknown> => {
  const common = {
    name: spec.name,
    project: PROJECT,
    tags: [...spec.tags],
    intervalSeconds: spec.intervalSeconds,
  };
  switch (spec.type) {
    case 'HTTP':
      return {
        ...common,
        target: spec.target,
        httpMethod: spec.httpMethod,
        expectedStatusCodes: [...spec.expectedStatusCodes],
        bodyAssertions: spec.bodyAssertions.map((a) => ({ ...a })),
        timeoutMs: spec.timeoutMs,
      };
    case 'SSL':
      return { ...common, target: spec.target, timeoutMs: spec.timeoutMs };
    case 'CRON':
      return { ...common, gracePeriodSeconds: spec.gracePeriodSeconds };
  }
};

/** Stable, retry-safe key per declared monitor (Pulse: 8-128 chars of [A-Za-z0-9._:-]). */
export const idempotencyKey = (spec: MonitorSpec): string =>
  `${PROJECT}:${spec.type.toLowerCase()}:${spec.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}`.slice(0, 128);

export const createArgs = (spec: MonitorSpec): Record<string, unknown> => ({
  type: spec.type,
  ...specFields(spec),
  idempotencyKey: idempotencyKey(spec),
});

export const updateArgs = (id: string, spec: MonitorSpec, paused: boolean): Record<string, unknown> => ({
  monitorId: id,
  ...specFields(spec),
  paused,
});

const parseIds = (value: string | undefined): string[] =>
  (value ?? '')
    .split(/[\s,]+/)
    .filter(Boolean)
    .sort();

/**
 * The deploy maintenance windows silence the monitors listed in GitHub Variables. Compares those lists
 * with the declared groups and returns one warning per group that drifted (ids are not secrets).
 */
export const maintenanceDrift = (
  desired: readonly MonitorSpec[],
  idsByName: ReadonlyMap<string, string>,
  current: Readonly<Record<MaintenanceGroup, string | undefined>>,
): string[] => {
  const warnings: string[] = [];
  for (const group of ['web', 'backend'] as const) {
    const expected = desired
      .filter((s) => s.type === 'HTTP' && s.maintenance === group)
      .map((s) => idsByName.get(s.name))
      .filter((id): id is string => id !== undefined)
      .sort();
    const variable = `PULSE_${group.toUpperCase()}_MONITOR_IDS`;
    if (expected.join(',') !== parseIds(current[group]).join(',')) {
      warnings.push(
        `${variable} differs from the declared ${group} monitors: gh variable set ${variable} --body "${expected.join(',')}"`,
      );
    }
  }
  return warnings;
};
