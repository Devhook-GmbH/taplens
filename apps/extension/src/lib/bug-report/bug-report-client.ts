import { sanitizeBugReportSubmission } from '@taplens/shared';

export type BugReportResult =
  | { readonly status: 'sent' }
  | { readonly status: 'rejected'; readonly reason: 'invalid-report' }
  | {
      readonly status: 'failed';
      readonly reason: 'network' | 'timeout' | 'http';
      readonly httpStatus?: number;
    };

export interface BugReportClientDeps {
  /** Full URL of the ingest Edge Function (built from validated env). */
  readonly endpoint: string;
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
}

/**
 * Sends a bug report the user has reviewed and explicitly asked to send (not subject to the
 * telemetry opt-out: it is a support request, privacy policy §2). Schema + redaction run before any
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
      return { status: 'sent' };
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
      return { status: 'failed', reason: timedOut ? 'timeout' : 'network' };
    }
  }
}
