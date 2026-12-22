import { normalizeFormatName } from '../metagame/format-detection.ts';
import type { FormatName } from '../schemas/formats.ts';
import { playerName } from './protocol.ts';

/** One match of the player's history on the client, as the import needs it (ADR-0063). */
export interface HistoryRow {
  /** The history's id of the match (not the match's own id). */
  readonly id: string;
  readonly startedAt: string;
  readonly endedAt?: string | undefined;
  readonly result: 'win' | 'loss' | 'draw';
  readonly format: FormatName;
  readonly ranked: boolean;
  /** Games won and lost, when the history says. */
  readonly won?: number | undefined;
  readonly lost?: number | undefined;
  /** The client's id of the player's deck. */
  readonly clientDeckId?: string | undefined;
  /** The opponent's username: device only, turned into a fingerprint by the background at once. */
  readonly opponent?: string | undefined;
}

export const MAX_HISTORY_ROWS = 100;
const MAX_CURSOR = 200;
const UUID = /^[0-9a-f-]{36}$/;
const RESULTS: Readonly<Record<string, HistoryRow['result']>> = { won: 'win', lost: 'loss', draw: 'draw' };

type Dict = Readonly<Record<string, unknown>>;
const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v);
const date = (v: unknown): string | null => {
  const t = typeof v === 'string' ? Date.parse(v) : Number.NaN;
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};
const games = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 9 ? v : undefined;

const row = (raw: unknown): HistoryRow | null => {
  if (!isDict(raw) || typeof raw.id !== 'string' || raw.id.length === 0 || raw.id.length > 128) return null;
  const startedAt = date(raw.createdAt);
  const result = typeof raw.result === 'string' ? RESULTS[raw.result] : undefined;
  if (!startedAt || !result) return null; // never started, or abandoned without a result
  const endedAt = date(raw.endedAt);
  const score = isDict(raw.score) ? raw.score : {};
  const opponents = Array.isArray(raw.opponents) ? raw.opponents : raw.opponent ? [raw.opponent] : [];
  const opponent = opponents.length === 1 && isDict(opponents[0]) ? playerName(opponents[0].username) : null;
  const won = games(score.you);
  const lost = games(score.opponent);
  return {
    id: raw.id,
    startedAt,
    ...(endedAt && endedAt >= startedAt ? { endedAt } : {}),
    result,
    format: normalizeFormatName(raw.formatId) ?? 'other',
    ranked: raw.stakes === 'ranked',
    ...(won === undefined ? {} : { won }),
    ...(lost === undefined ? {} : { lost }),
    ...(typeof raw.deckId === 'string' && UUID.test(raw.deckId) ? { clientDeckId: raw.deckId } : {}),
    ...(opponent ? { opponent } : {}),
  };
};

/**
 * Strict allow-list projection of one page of the player's match history (ADR-0063), in the page,
 * before the bridge: the fields above only, of finished matches only, and the next page's cursor.
 * Never throws; anything unexpected yields null.
 */
export const projectHistoryPage = (raw: unknown): { rows: HistoryRow[]; next: string | null } | null => {
  try {
    if (!isDict(raw) || !Array.isArray(raw.matches)) return null;
    const rows = raw.matches
      .slice(0, MAX_HISTORY_ROWS)
      .map(row)
      .filter((r): r is HistoryRow => r !== null);
    const next =
      typeof raw.nextCursor === 'string' && raw.nextCursor.length <= MAX_CURSOR ? raw.nextCursor : null;
    return { rows, next: next || null };
  } catch {
    return null;
  }
};

/** The player's own standing on one ladder (ADR-0063, device only). */
export interface Ladder {
  readonly format: FormatName;
  /** The number the client shows (its score, else its rating). */
  readonly rating: number;
  readonly rank?: number | undefined;
  readonly provisional?: boolean | undefined;
}

const MAX_LADDERS = 20;
const finite = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Strict projection of the player's ranked standing, in the page: per format, the numbers only. */
export const projectLadders = (raw: unknown): Ladder[] => {
  try {
    if (!isDict(raw) || !Array.isArray(raw.ladders)) return [];
    return raw.ladders.slice(0, MAX_LADDERS).flatMap((l): Ladder[] => {
      if (!isDict(l)) return [];
      const format = normalizeFormatName(l.formatId);
      const rating = finite(l.score) ?? finite(l.rating);
      if (!format || format === 'other' || rating === null || rating < 0 || rating > 100_000) return [];
      const rank = finite(l.rank);
      return [
        {
          format,
          rating,
          ...(rank !== null && Number.isInteger(rank) && rank >= 1 ? { rank } : {}),
          ...(typeof l.provisional === 'boolean' ? { provisional: l.provisional } : {}),
        },
      ];
    });
  } catch {
    return [];
  }
};
