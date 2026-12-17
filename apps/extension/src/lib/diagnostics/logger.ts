import {
  type DiagnosticEvent,
  type DiagnosticSnapshot,
  DiagnosticSnapshotSchema,
  redactText,
} from '@taplens/shared';
import type { TapLensDatabase } from '../db/database';
import { isQuotaError } from '../errors';

const MAX_EVENTS = 100;

/**
 * Ring-buffer diagnostic log. Every message is redacted *before* it is persisted.
 * Logging is best-effort: it must never throw into the caller (a full disk is not a crash).
 */
export class DiagnosticLogger {
  constructor(private readonly db: TapLensDatabase) {}

  async log(level: DiagnosticEvent['level'], code: string, message: string): Promise<boolean> {
    try {
      await this.db.transaction('rw', this.db.diagnostics, async () => {
        await this.db.diagnostics.add({
          ts: new Date().toISOString(),
          level,
          code,
          message: redactText(message),
        });
        const excess = (await this.db.diagnostics.count()) - MAX_EVENTS;
        if (excess > 0) {
          const oldest = await this.db.diagnostics.orderBy('id').limit(excess).primaryKeys();
          await this.db.diagnostics.bulkDelete(oldest);
        }
      });
      return true;
    } catch (error) {
      if (isQuotaError(error)) {
        // Free space by dropping the older half of the buffer; the event itself is lost.
        await this.db.diagnostics
          .orderBy('id')
          .limit(MAX_EVENTS / 2)
          .delete()
          .catch(() => undefined);
      }
      return false;
    }
  }

  async recent(): Promise<DiagnosticEvent[]> {
    try {
      const rows = await this.db.diagnostics.orderBy('id').reverse().limit(MAX_EVENTS).toArray();
      return rows.map(({ ts, level, code, message }) => ({ ts, level, code, message }));
    } catch {
      return [];
    }
  }
}

export type BrowserFamily = DiagnosticSnapshot['browser'];

export const detectBrowser = (
  userAgent: string,
  isBrave = false,
): { family: BrowserFamily; major?: number } => {
  const match = (re: RegExp) => {
    const m = userAgent.match(re);
    return m?.[1] ? Number.parseInt(m[1], 10) : undefined;
  };
  const withMajor = (family: BrowserFamily, major: number | undefined) =>
    major === undefined ? { family } : { family, major };
  if (/Edg\//.test(userAgent)) return withMajor('edge', match(/Edg\/(\d+)/));
  if (/OPR\//.test(userAgent)) return withMajor('opera', match(/OPR\/(\d+)/));
  if (isBrave) return withMajor('brave', match(/Chrome\/(\d+)/));
  if (/Chrome\//.test(userAgent)) return withMajor('chrome', match(/Chrome\/(\d+)/));
  // Desktop and Android Firefox both carry "Firefox/<major>"; Chromium user agents never do.
  if (/Firefox\//.test(userAgent)) return withMajor('firefox', match(/Firefox\/(\d+)/));
  return { family: 'other' };
};

/** Build the bug-report snapshot. The strict schema is the final allow-list gate. */
export const buildSnapshot = (input: {
  extensionVersion: string;
  userAgent: string;
  isBrave: boolean;
  contractVersion: string;
  overlayCollapsed: boolean;
  matchesStored: number;
  events: DiagnosticEvent[];
}) => {
  const browser = detectBrowser(input.userAgent, input.isBrave);
  return DiagnosticSnapshotSchema.parse({
    extensionVersion: input.extensionVersion,
    browser: browser.family,
    ...(browser.major === undefined ? {} : { browserMajorVersion: browser.major }),
    contractVersion: input.contractVersion,
    overlayCollapsed: input.overlayCollapsed,
    matchesStored: input.matchesStored,
    // Events written by older builds may not satisfy today's schema: keep only valid ones.
    events: input.events.filter((event) => /^[a-z0-9]+(\.[a-z0-9-]+)+$/.test(event.code)).slice(0, 100),
  });
};
