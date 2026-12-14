import * as z from 'zod/mini';
import { CardEntrySchema, FormatSchema } from './card.ts';
import { GameResultSchema } from './match.ts';

/**
 * Anonymous sideboard telemetry (explicit opt-in, kept 12 months; see docs/privacy-by-design.md).
 *
 * PRIVACY CONTRACT — enforced by `z.strictObject` (unknown keys are rejected, not stripped):
 *  - only cards, archetypes, game number, play/draw and result;
 *  - NO user id, username, opponent name, IP, timestamps finer than the ISO week, device data.
 * Changing this schema requires a privacy review (see .claude/rules/privacy-gdpr.md).
 */
export const TELEMETRY_SCHEMA_VERSION = 1 as const;

export const SideboardTelemetryEventSchema = z.strictObject({
  schemaVersion: z.literal(TELEMETRY_SCHEMA_VERSION),
  /** ISO week, e.g. "2026-W49": coarse enough to prevent re-identification via timing. */
  isoWeek: z.string().check(z.regex(/^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/)),
  format: FormatSchema,
  playerArchetypeId: z.string().check(z.minLength(1), z.maxLength(80)),
  opponentArchetypeId: z.string().check(z.minLength(1), z.maxLength(80)),
  gameNumber: z.number().check(z.int(), z.gte(2), z.lte(5)),
  onThePlay: z.boolean(),
  sideIn: z.array(CardEntrySchema).check(z.maxLength(30)),
  sideOut: z.array(CardEntrySchema).check(z.maxLength(30)),
  result: GameResultSchema,
});
export type SideboardTelemetryEvent = z.infer<typeof SideboardTelemetryEventSchema>;

export const toIsoWeek = (date: Date): string => {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
};
