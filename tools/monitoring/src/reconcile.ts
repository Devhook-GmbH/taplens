/**
 * Reconciles the Devhook Pulse project with src/monitors.ts (ADR-0057). Run by
 * .github/workflows/monitoring.yml; locally: MODE=plan pnpm --filter @taplens/monitoring-tools reconcile
 * with the variables of MonitoringEnvSchema exported (never from a committed file).
 */
import { MonitoringEnvSchema, parseEnv } from '@taplens/shared/env';
import { runPlan } from './apply.ts';
import { desiredMonitors, PROJECT } from './monitors.ts';
import { maintenanceDrift, planReconcile } from './plan.ts';
import { createPulseClient, listProjectMonitors } from './pulse-client.ts';

const main = async () => {
  const env = parseEnv(MonitoringEnvSchema, process.env, 'monitoring');
  const client = createPulseClient({ url: env.PULSE_MCP_URL, apiKey: env.PULSE_MONITORS_API_KEY, fetch });
  const desired = desiredMonitors({ siteUrl: env.PUBLIC_SITE_URL, apiBaseUrl: env.WXT_API_BASE_URL });
  const existing = await listProjectMonitors(client, PROJECT);
  const plan = planReconcile(desired, existing, { heartbeatsActive: env.ENABLE_DB_BACKUP });

  const apply = env.MODE === 'apply';
  const report = await runPlan(plan, client, apply);
  console.info(
    `Pulse project "${PROJECT}": ${desired.length} declared, ${existing.length} found (${env.MODE}).`,
  );
  for (const line of report.lines) console.info(line);
  const pendingCreates = !apply && plan.actions.some((a) => a.kind === 'create');
  if (pendingCreates)
    console.info('Maintenance-window lists are checked after the new monitors exist (MODE=apply).');
  else
    for (const warning of maintenanceDrift(desired, report.idsByName, {
      web: env.PULSE_WEB_MONITOR_IDS,
      backend: env.PULSE_BACKEND_MONITOR_IDS,
    }))
      console.info(`::warning title=Pulse maintenance windows::${warning}`);
  for (const conflict of plan.conflicts) console.info(`::error title=Pulse monitors::${conflict}`);
  if (plan.conflicts.length > 0) process.exitCode = 1;
};

main().catch((error: unknown) => {
  // EnvValidationError lists variable names and PulseError tool names and codes: never values.
  console.error(error instanceof Error ? error.message : 'unknown error');
  console.info('::error title=Pulse monitors::reconcile failed (see the log above)');
  process.exitCode = 1;
});
