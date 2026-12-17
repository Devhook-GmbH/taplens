import * as z from 'zod/mini';

export const LogLevelSchema = z.enum(['debug', 'info', 'warn', 'error']);

export const DiagnosticEventSchema = z.strictObject({
  ts: z.iso.datetime(),
  level: LogLevelSchema,
  /** Stable machine-readable code, e.g. "detector.selector-miss". */
  code: z.string().check(z.regex(/^[a-z0-9]+(\.[a-z0-9-]+)+$/)),
  message: z.string().check(z.maxLength(500)),
});
export type DiagnosticEvent = z.infer<typeof DiagnosticEventSchema>;

/** Bug-report snapshot. Allow-list by construction: only these keys can ever leave the device. */
export const DiagnosticSnapshotSchema = z.strictObject({
  extensionVersion: z.string().check(z.maxLength(32)),
  browser: z.enum(['chrome', 'edge', 'brave', 'opera', 'firefox', 'other']),
  browserMajorVersion: z.optional(z.number().check(z.int(), z.nonnegative())),
  contractVersion: z.string().check(z.maxLength(32)),
  overlayCollapsed: z.boolean(),
  matchesStored: z.number().check(z.int(), z.nonnegative()),
  events: z.array(DiagnosticEventSchema).check(z.maxLength(100)),
});
export type DiagnosticSnapshot = z.infer<typeof DiagnosticSnapshotSchema>;
