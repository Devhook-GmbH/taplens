import { BugReportReceiptSchema, sanitizeBugReportSubmission } from '@taplens/shared';

export type BugReportResult =
  /** `reportId`: the server's reference for the report (absent from servers older than ADR-0044). */
  | { readonly status: 'sent'; readonly reportId?: string }
  | { readonly status: 'rejected'; readonly reason: 'invalid-report' }
  | {
      readonly status: 'failed';
      readonly reason: 'network' | 'timeout' | 'http';
      readonly httpStatus?: number;
    };

/** The reference in the ingest receipt; a receipt without one (or unreadable) is still a success. */
const readReportId = async (response: Response): Promise<{ reportId?: string }> => {
  try {
    const receipt = BugReportReceiptSchema.safeParse(await response.json());
    return receipt.success ? { reportId: receipt.data.id } : {};
  } catch {
    return {};
  }
};

export interface BugReportClientDeps {
  /** Full URL of the ingest Edge Function (built from validated env). */
  readonly endpoint: string;
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
}

/**
 * Sends a bug report the user has reviewed and explicitly asked to send (not subject to the
 * telemetry opt-in: it is a support request, privacy policy §3). Schema + redaction run before any
 * network call; it never throws.
 */
export class BugReportClient {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(private readonly deps: BugReportClientDeps) {
    this.fetchImpl = deps.fetch ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = deps.timeoutMs ?? 10_000;
  }

  async send(input: unknown): Promise<BugReportResult> {
    const report = sanitizeBugReportSubmission(input);
    if (!report) return { status: 'rejected', reason: 'invalid-report' };

    try {
      const response = await this.fetchImpl(this.deps.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(report),
        credentials: 'omit',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) return { status: 'failed', reason: 'http', httpStatus: response.status };
      return { status: 'sent', ...(await readReportId(response)) };
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
      return { status: 'failed', reason: timedOut ? 'timeout' : 'network' };
    }
  }
}
