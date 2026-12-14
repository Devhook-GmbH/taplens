import * as z from 'zod/mini';
import {
  BUG_REPORT_DESCRIPTION_MAX,
  type BugReport,
  BugReportStatusSchema,
  type BugReportSubmission,
  BugReportSubmissionSchema,
} from '../schemas/bug-report.ts';
import { DiagnosticSnapshotSchema } from '../schemas/diagnostics.ts';
import { redactText } from './sanitize.ts';

/**
 * Validates and scrubs a bug report. Runs on the device before sending AND in the ingest function
 * (never trust the client): free text and diagnostic messages pass through `redactText`.
 * Returns null when the payload does not satisfy the privacy contract.
 */
export const sanitizeBugReportSubmission = (input: unknown): BugReportSubmission | null => {
  const parsed = BugReportSubmissionSchema.safeParse(input);
  if (!parsed.success) return null;
  const { snapshot, description } = parsed.data;
  const text = description ? redactText(description, BUG_REPORT_DESCRIPTION_MAX) : '';
  return {
    snapshot: {
      ...snapshot,
      events: snapshot.events.map((event) => ({ ...event, message: redactText(event.message, 500) })),
    },
    ...(text ? { description: text } : {}),
  };
};

/** Row shape of `public.bug_reports` as returned by PostgREST (snake_case, timestamptz strings). */
const BugReportRowSchema = z.object({
  id: z.uuid(),
  created_at: z.string(),
  status: BugReportStatusSchema,
  resolved_at: z.nullable(z.string()),
  description: z.nullable(z.string()),
  snapshot: z.unknown(),
});

const toIso = (value: string): string | null => {
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
};

/**
 * Validate-on-read mapper for the admin dashboard. An unreadable row returns null (the caller counts
 * it as skipped); a readable row whose snapshot no longer fits today's schema keeps `snapshot: null`.
 */
export const toBugReport = (row: unknown): BugReport | null => {
  const parsed = BugReportRowSchema.safeParse(row);
  if (!parsed.success) return null;
  const createdAt = toIso(parsed.data.created_at);
  const resolvedAt = parsed.data.resolved_at === null ? null : toIso(parsed.data.resolved_at);
  if (createdAt === null || (parsed.data.resolved_at !== null && resolvedAt === null)) return null;
  const snapshot = DiagnosticSnapshotSchema.safeParse(parsed.data.snapshot);
  return {
    id: parsed.data.id,
    createdAt,
    status: parsed.data.status,
    resolvedAt,
    description: parsed.data.description,
    snapshot: snapshot.success ? snapshot.data : null,
  };
};
