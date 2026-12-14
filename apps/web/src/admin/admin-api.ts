import {
  type AdminOverview,
  AdminOverviewSchema,
  type AdminRequest,
  type BugReport,
  type BugReportFilter,
  type BugReportList,
  BugReportListSchema,
  type BugReportStatus,
  BugReportUpdateSchema,
} from '@taplens/shared';
import type * as z from 'zod/mini';

export type ApiFailure =
  | 'unauthenticated'
  | 'forbidden'
  | 'not-found'
  | 'invalid-request'
  | 'network'
  | 'timeout'
  | 'http'
  | 'invalid-response';

export type ApiResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly reason: ApiFailure };

/** What the dashboard needs from the backend (a port: tests and E2E substitute it freely). */
export interface AdminApi {
  overview(): Promise<ApiResult<AdminOverview>>;
  listBugReports(status: BugReportFilter): Promise<ApiResult<BugReportList>>;
  setBugReportStatus(id: string, status: BugReportStatus): Promise<ApiResult<BugReport>>;
}

export interface AdminApiDeps {
  readonly supabaseUrl: string;
  readonly publishableKey: string;
  /** Returns a valid access token, or null when the user must sign in again. */
  readonly accessToken: () => Promise<string | null>;
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
}

const STATUS_FAILURES: Readonly<Record<number, ApiFailure>> = {
  400: 'invalid-request',
  401: 'unauthenticated',
  403: 'forbidden',
  404: 'not-found',
};

/** HTTP adapter for the `admin-api` Edge Function. Never throws; every response is schema-validated. */
export class HttpAdminApi implements AdminApi {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(private readonly deps: AdminApiDeps) {
    this.fetchImpl = deps.fetch ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = deps.timeoutMs ?? 15_000;
  }

  overview() {
    return this.call({ action: 'overview' }, AdminOverviewSchema);
  }

  listBugReports(status: BugReportFilter) {
    return this.call({ action: 'bug-reports.list', status, limit: 100 }, BugReportListSchema);
  }

  async setBugReportStatus(id: string, status: BugReportStatus): Promise<ApiResult<BugReport>> {
    const result = await this.call({ action: 'bug-reports.set-status', id, status }, BugReportUpdateSchema);
    return result.ok ? { ok: true, data: result.data.report } : result;
  }

  private async call<S extends z.ZodMiniType>(
    request: AdminRequest,
    schema: S,
  ): Promise<ApiResult<z.infer<S>>> {
    const token = await this.deps.accessToken();
    if (!token) return { ok: false, reason: 'unauthenticated' };

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.deps.supabaseUrl}/functions/v1/admin-api`, {
        method: 'POST',
        headers: {
          apikey: this.deps.publishableKey,
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(request),
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
      return { ok: false, reason: timedOut ? 'timeout' : 'network' };
    }

    if (!response.ok) return { ok: false, reason: STATUS_FAILURES[response.status] ?? 'http' };
    const parsed = schema.safeParse(await response.json().catch(() => undefined));
    return parsed.success ? { ok: true, data: parsed.data } : { ok: false, reason: 'invalid-response' };
  }
}
