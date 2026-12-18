import * as z from 'zod/mini';
import { nonEmpty, optionalFlag, optionalText, secureUrl } from './primitives.ts';

/**
 * Devhook Pulse monitors as code (tools/monitoring, ADR-0057) — runs only inside GitHub Actions.
 * Targets and names are rendered from the public site and API URLs: no domain lives in the code.
 */
export const MonitoringEnvSchema = z.object({
  /** Workspace key with monitors:read + monitors:write (never the deploy key, which only reads). */
  PULSE_MONITORS_API_KEY: nonEmpty.check(
    z.startsWith('dp_live_', { message: 'must be a Pulse key (dp_live_…)' }),
  ),
  PULSE_MCP_URL: secureUrl,
  PUBLIC_SITE_URL: secureUrl,
  WXT_API_BASE_URL: secureUrl,
  /** Nightly backup + retention watchdog switched on: their heartbeat monitors may page. */
  ENABLE_DB_BACKUP: optionalFlag,
  /** Current deploy maintenance-window lists, compared with the declared groups (drift warning). */
  PULSE_WEB_MONITOR_IDS: optionalText,
  PULSE_BACKEND_MONITOR_IDS: optionalText,
  /** plan: read and report only. apply: create and update monitors. */
  MODE: z._default(z.enum(['plan', 'apply']), 'plan'),
});
export type MonitoringEnv = z.infer<typeof MonitoringEnvSchema>;
