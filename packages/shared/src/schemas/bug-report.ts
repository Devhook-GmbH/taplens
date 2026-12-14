import * as z from 'zod/mini';
import { DiagnosticSnapshotSchema } from './diagnostics.ts';

export const BUG_REPORT_DESCRIPTION_MAX = 1_000;

/**
 * What the extension sends, only after the user has reviewed the snapshot (privacy contract:
 * allow-listed snapshot + optional free text that is redacted on the device AND on the server).
 * `strictObject`: no identifiers can be smuggled in as extra keys.
 */
export const BugReportSubmissionSchema = z.strictObject({
  snapshot: DiagnosticSnapshotSchema,
  description: z.optional(z.string().check(z.trim(), z.maxLength(BUG_REPORT_DESCRIPTION_MAX))),
});
export type BugReportSubmission = z.infer<typeof BugReportSubmissionSchema>;

export const BugReportStatusSchema = z.enum(['open', 'resolved']);
export type BugReportStatus = z.infer<typeof BugReportStatusSchema>;

/**
 * Admin view of a stored report. `snapshot: null` = the stored JSON no longer satisfies today's
 * schema (legacy/corrupted row): the report stays visible instead of silently disappearing.
 */
export const BugReportSchema = z.strictObject({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  status: BugReportStatusSchema,
  resolvedAt: z.nullable(z.iso.datetime()),
  description: z.nullable(z.string()),
  snapshot: z.nullable(DiagnosticSnapshotSchema),
});
export type BugReport = z.infer<typeof BugReportSchema>;
