import { SideboardTelemetryEventSchema } from '@taplens/shared';

export type TelemetryResult =
  | { readonly status: 'sent'; readonly accepted: number }
  | { readonly status: 'skipped'; readonly reason: 'opted-out' | 'empty' }
  | { readonly status: 'rejected'; readonly reason: 'invalid-event' }
  | {
      readonly status: 'failed';
      readonly reason: 'network' | 'timeout' | 'http';
      readonly httpStatus?: number;
    };

export interface TelemetryClientDeps {
  /** Full URL of the ingest Edge Function (built from validated env). */
  readonly endpoint: string;
  readonly isOptedOut: () => Promise<boolean>;
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
}

const MAX_BATCH = 10;

/**
 * Sends anonymous sideboard events. Order of checks is a privacy guarantee:
 * opt-out → schema → network. It never throws: telemetry must not affect gameplay.
 */
export class TelemetryClient {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(private readonly deps: TelemetryClientDeps) {
    this.fetchImpl = deps.fetch ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = deps.timeoutMs ?? 5_000;
  }

  async send(events: readonly unknown[]): Promise<TelemetryResult> {
    if (await this.optedOut()) return { status: 'skipped', reason: 'opted-out' };
    if (events.length === 0) return { status: 'skipped', reason: 'empty' };

    const parsed = SideboardTelemetryEventSchema.array().max(MAX_BATCH).safeParse(events);
    if (!parsed.success) return { status: 'rejected', reason: 'invalid-event' };

    try {
      const response = await this.fetchImpl(this.deps.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(parsed.data),
        credentials: 'omit',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) return { status: 'failed', reason: 'http', httpStatus: response.status };
      return { status: 'sent', accepted: parsed.data.length };
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
      return { status: 'failed', reason: timedOut ? 'timeout' : 'network' };
    }
  }

  /** Fail closed: if the preference cannot be read, behave as opted out. */
  private async optedOut(): Promise<boolean> {
    try {
      return await this.deps.isOptedOut();
    } catch {
      return true;
    }
  }
}
