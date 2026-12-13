import { z } from 'zod';
import { BugReportSchema, BugReportStatusSchema } from './bug-report.ts';

const count = z.number().int().nonnegative();

/**
 * Aggregates returned by the `admin_overview()` SQL function. Counts only: no row of end-user data
 * (synced matches, e-mails, telemetry rows) ever reaches the dashboard.
 */
export const AdminOverviewRawSchema = z.strictObject({
  generatedAt: z.iso.datetime(),
  /** Registered (optional, free) accounts. Extension users without one are anonymous and not counted. */
  accounts: z.strictObject({ total: count, active7d: count, active30d: count }),
  matches: z.strictObject({
    /** Anonymous sideboard telemetry rows (games 2+ of opted-in players). */
    telemetryGames: count,
    /** Matches stored by the optional cloud sync. */
    syncedMatches: count,
  }),
  archetypes: z.array(z.strictObject({ archetypeId: z.string().min(1), games: count, wins: count })).max(50),
  sideboardWeeks: z.array(z.strictObject({ isoWeek: z.string(), events: count })).max(53),
  topSideInCards: z.array(z.strictObject({ name: z.string().min(1), copies: count })).max(50),
  bugReports: z.strictObject({ open: count, resolved: count }),
});
export type AdminOverviewRaw = z.infer<typeof AdminOverviewRawSchema>;

/** What the admin API returns: the validated aggregates as they are (TapLens has no paid plans). */
export const AdminOverviewSchema = AdminOverviewRawSchema;
export type AdminOverview = z.infer<typeof AdminOverviewSchema>;

export const BugReportFilterSchema = z.enum(['open', 'resolved', 'all']);
export type BugReportFilter = z.infer<typeof BugReportFilterSchema>;

export const ADMIN_LIST_LIMIT_MAX = 100;

/** Requests accepted by the `admin-api` Edge Function. */
export const AdminRequestSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('overview') }),
  z.strictObject({
    action: z.literal('bug-reports.list'),
    status: BugReportFilterSchema.default('open'),
    limit: z.number().int().min(1).max(ADMIN_LIST_LIMIT_MAX).default(50),
  }),
  z.strictObject({
    action: z.literal('bug-reports.set-status'),
    id: z.uuid(),
    status: BugReportStatusSchema,
  }),
]);
export type AdminRequest = z.input<typeof AdminRequestSchema>;

export const BugReportListSchema = z.strictObject({
  reports: z.array(BugReportSchema),
  /** Rows that could not be read at all (reported, never silently dropped). */
  skipped: count,
});
export type BugReportList = z.infer<typeof BugReportListSchema>;

export const BugReportUpdateSchema = z.strictObject({ report: BugReportSchema });

export const AdminErrorCodeSchema = z.enum([
  'unauthenticated',
  'forbidden',
  'invalid-request',
  'not-found',
  'internal',
]);
export type AdminErrorCode = z.infer<typeof AdminErrorCodeSchema>;
export const AdminErrorSchema = z.strictObject({ error: AdminErrorCodeSchema });
