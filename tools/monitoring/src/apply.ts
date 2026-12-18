import type { MonitorSpec } from './monitors.ts';
import { createArgs, type Plan, updateArgs } from './plan.ts';
import { createdMonitorId, type PulseClient } from './pulse-client.ts';

export interface Report {
  readonly lines: readonly string[];
  /** Name → id of every declared monitor after the run (for the maintenance-window check). */
  readonly idsByName: ReadonlyMap<string, string>;
}

const describe = (spec: MonitorSpec, paused: boolean) =>
  `${spec.type} "${spec.name}"${paused ? ' (paused until ENABLE_DB_BACKUP=true)' : ''}`;

/** Prints the plan; with `apply` also executes it. Logs names and ids only, never tool answers. */
export const runPlan = async (plan: Plan, client: PulseClient, apply: boolean): Promise<Report> => {
  const lines: string[] = [];
  const idsByName = new Map<string, string>();
  for (const action of plan.actions) {
    if (action.kind === 'update') {
      idsByName.set(action.spec.name, action.id);
      if (apply) await client.callTool('update_monitor', updateArgs(action.id, action.spec, action.paused));
      lines.push(`${apply ? 'updated' : 'would update'} ${describe(action.spec, action.paused)}`);
      continue;
    }
    if (!apply) {
      lines.push(`would create ${describe(action.spec, action.paused)}`);
      continue;
    }
    const id = createdMonitorId(await client.callTool('create_monitor', createArgs(action.spec)));
    idsByName.set(action.spec.name, id);
    // create_monitor has no `paused`: a heartbeat of a job not switched on is paused right after.
    if (action.paused) await client.callTool('update_monitor', { monitorId: id, paused: true });
    lines.push(`created ${describe(action.spec, action.paused)}`);
    if (action.spec.type === 'CRON') {
      lines.push(
        `  → its ingest URL is a credential and is not logged: reveal it in Pulse (or get_monitor_ingest_url) and run ` +
          `gh secret set ${action.spec.heartbeatSecret}`,
      );
    }
  }
  for (const monitor of plan.unmanaged)
    lines.push(`unmanaged (left as is) ${monitor.type} "${monitor.name}": declare it or remove it by hand`);
  return { lines, idsByName };
};
