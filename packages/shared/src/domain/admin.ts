import { z } from 'zod';
import {
  type AdminErrorCode,
  type AdminOverview,
  AdminOverviewRawSchema,
  AdminRequestSchema,
  type BugReportFilter,
  type BugReportList,
} from '../schemas/admin.ts';
import type { BugReport, BugReportStatus } from '../schemas/bug-report.ts';
import { toBugReport } from './bug-report.ts';

/**
 * Parses the `ADMIN_EMAILS` allow-list (comma/whitespace separated, case-insensitive).
 * Invalid entries are ignored; an empty or missing value yields an empty set ⇒ nobody is admin
 * (fail closed).
 */
export const parseAdminEmails = (raw: string | undefined): ReadonlySet<string> =>
  new Set(
    (raw ?? '')
      .split(/[\s,;]+/)
      .map((entry) => entry.trim().toLowerCase())
      .filter((entry) => z.email().safeParse(entry).success),
  );

/** Facts about the caller, taken from a JWT already verified by Supabase Auth. */
export interface AdminIdentity {
  readonly email: string | null;
  readonly emailConfirmed: boolean;
  /** `app_metadata.role`: writable only with the service role, never by the user. */
  readonly role: unknown;
}

/**
 * Two independent conditions, both required: the e-mail is in the deploy-time allow-list (env) AND
 * the account carries the `admin` role that the database RLS policies check as well.
 */
export const isAuthorizedAdmin = (identity: AdminIdentity, allowList: ReadonlySet<string>): boolean =>
  identity.emailConfirmed &&
  identity.role === 'admin' &&
  identity.email !== null &&
  allowList.has(identity.email.trim().toLowerCase());

export const conversionRate = (activePro: number, accounts: number): number | null =>
  accounts > 0 ? Math.min(1, activePro / accounts) : null;

/** Data access needed by the admin API (implemented with the caller's JWT, so RLS applies). */
export interface AdminPorts {
  overview(): Promise<unknown>;
  listBugReports(query: { status: BugReportFilter; limit: number }): Promise<readonly unknown[]>;
  /** Returns the updated row, or null when no row with that id is visible to the caller. */
  setBugReportStatus(id: string, status: BugReportStatus): Promise<unknown | null>;
}

export type AdminResult =
  | { readonly status: 200; readonly body: AdminOverview | BugReportList | { report: BugReport } }
  | { readonly status: 400 | 401 | 403 | 404 | 500; readonly body: { error: AdminErrorCode } };

const fail = (status: 400 | 401 | 403 | 404 | 500, error: AdminErrorCode): AdminResult => ({
  status,
  body: { error },
});

/**
 * Admin API use cases, framework-free (runs in the Deno Edge Function, unit-tested in Node).
 * Order is a security guarantee: authentication → authorisation → input validation → data access.
 * Errors never echo inputs, identities or database messages.
 */
export const handleAdminRequest = async (input: {
  identity: AdminIdentity | null;
  allowList: ReadonlySet<string>;
  body: unknown;
  ports: AdminPorts;
}): Promise<AdminResult> => {
  if (!input.identity) return fail(401, 'unauthenticated');
  if (!isAuthorizedAdmin(input.identity, input.allowList)) return fail(403, 'forbidden');

  const request = AdminRequestSchema.safeParse(input.body);
  if (!request.success) return fail(400, 'invalid-request');

  try {
    switch (request.data.action) {
      case 'overview': {
        const raw = AdminOverviewRawSchema.safeParse(await input.ports.overview());
        if (!raw.success) return fail(500, 'internal');
        const rate = conversionRate(raw.data.plans.activePro, raw.data.accounts.total);
        return { status: 200, body: { ...raw.data, conversionRate: rate } };
      }
      case 'bug-reports.list': {
        const { status, limit } = request.data;
        const rows = await input.ports.listBugReports({ status, limit });
        const reports = rows.map(toBugReport);
        const valid = reports.filter((report): report is BugReport => report !== null);
        return { status: 200, body: { reports: valid, skipped: reports.length - valid.length } };
      }
      case 'bug-reports.set-status': {
        const row = await input.ports.setBugReportStatus(request.data.id, request.data.status);
        if (row === null) return fail(404, 'not-found');
        const report = toBugReport(row);
        return report ? { status: 200, body: { report } } : fail(500, 'internal');
      }
    }
  } catch {
    return fail(500, 'internal');
  }
};
