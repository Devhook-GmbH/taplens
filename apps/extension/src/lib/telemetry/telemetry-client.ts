import { SideboardTelemetryEventSchema } from '@taplens/shared';
import { isLocalArchetype } from '@taplens/shared/other-archetype';
import * as z from 'zod/mini';

export type TelemetryResult =
  | { readonly status: 'sent'; readonly accepted: number }
  | { readonly status: 'skipped'; readonly reason: 'no-consent' | 'empty' }
  | { readonly status: 'rejected'; readonly reason: 'invalid-event' }
  | {
      readonly status: 'failed';
      readonly reason: 'network' | 'timeout' | 'http';
      readonly httpStatus?: number;
    };

export interface TelemetryClientDeps {
  /** Full URL of the ingest Edge Function (built from validated env). */
  readonly endpoint: string;
  /** True only when the user opted in (and, on Firefox, granted the data-collection permission). */
  readonly hasConsent: () => Promise<boolean>;
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
}

const MAX_BATCH = 10;

/**
 * Sends anonymous sideboard events. Order of checks is a privacy guarantee:
 * consent → schema → no device-only archetype → network. It never throws: telemetry must not affect
 * gameplay.
 */
export class TelemetryClient {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(private readonly deps: TelemetryClientDeps) {
    this.fetchImpl = deps.fetch ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = deps.timeoutMs ?? 5_000;
  }

  async send(events: readonly unknown[]): Promise<TelemetryResult> {
    if (!(await this.consented())) return { status: 'skipped', reason: 'no-consent' };
    if (events.length === 0) return { status: 'skipped', reason: 'empty' };

    const parsed = z.array(SideboardTelemetryEventSchema).check(z.maxLength(MAX_BATCH)).safeParse(events);
    if (!parsed.success) return { status: 'rejected', reason: 'invalid-event' };
    // "Other" and the player's own deck names never leave the device (ADR-0045), whoever built the event.
    if (
      parsed.data.some(
        (e) => isLocalArchetype(e.playerArchetypeId) || isLocalArchetype(e.opponentArchetypeId),
      )
    )
      return { status: 'rejected', reason: 'invalid-event' };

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

  /** Fail closed: anything but an explicit `true` (including an unreadable preference) is "no". */
  private async consented(): Promise<boolean> {
    try {
      return (await this.deps.hasConsent()) === true;
    } catch {
      return false;
    }
  }
}
