/** Resend's REST API (a third-party endpoint, like the one the official SDK hard-codes). */
const RESEND_EMAILS = 'https://api.resend.com/emails';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface BugReportNotifierOptions {
  readonly apiKey: string | undefined;
  /** Verified sender, `Name <address>` (RESEND_FROM). */
  readonly from: string | undefined;
  /** The admins (ADMIN_EMAILS): the people who triage reports in /admin. */
  readonly to: ReadonlySet<string>;
  /** The landing (SITE_URL): the e-mail links to its /admin page. */
  readonly siteUrl: string | undefined;
  /** Injected: the Edge Function passes the runtime's fetch, tests a fake. */
  readonly fetch: typeof fetch;
  readonly timeoutMs?: number;
}

export type BugReportNotification = 'sent' | 'skipped' | 'failed';

/**
 * The e-mail that tells the admins a bug report arrived. Privacy by construction: it carries the
 * report's random id and a link to the admin dashboard, never the snapshot, the description or
 * anything about the sender; the content is read only in /admin, behind both admin checks (ADR-0007).
 */
export const bugReportNotificationEmail = (reportId: string, siteUrl: string) => {
  const admin = new URL('/admin', siteUrl).toString();
  return {
    subject: `TapLens: new bug report ${reportId.slice(0, 8)}`,
    text: [
      'A new bug report arrived.',
      '',
      `Reference: ${reportId}`,
      `Read and triage it in the admin dashboard: ${admin}`,
      '',
      'This e-mail never contains the report itself.',
    ].join('\n'),
  };
};

/**
 * Best-effort admin notification for a stored bug report. Never throws and never logs a response
 * body: the report is already saved, so a failed e-mail must not fail the user's request. Missing
 * configuration (no key, sender, recipients or site) skips quietly, so the feature can stay off.
 */
export const createBugReportNotifier = ({
  apiKey,
  from,
  to,
  siteUrl,
  fetch: request,
  timeoutMs = 5_000,
}: BugReportNotifierOptions) => {
  const configured = Boolean(apiKey && from && to.size > 0 && siteUrl && URL.canParse(siteUrl));
  return async (reportId: string): Promise<BugReportNotification> => {
    if (!configured || !UUID.test(reportId)) return 'skipped';
    const email = bugReportNotificationEmail(reportId, siteUrl as string);
    try {
      const res = await request(RESEND_EMAILS, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
          // One e-mail per report even if the function retries (Resend keeps keys for 24 h).
          'idempotency-key': `bug-report-${reportId}`,
        },
        body: JSON.stringify({ from, to: [...to], subject: email.subject, text: email.text }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      return res.ok ? 'sent' : 'failed';
    } catch {
      return 'failed';
    }
  };
};
