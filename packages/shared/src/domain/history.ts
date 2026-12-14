import * as z from 'zod/mini';
import type { Format } from '../schemas/card.ts';
import { type Deck, DeckSchema } from '../schemas/deck.ts';
import { type GameResult, type Match, MatchSchema } from '../schemas/match.ts';

/** Filters of the match history (all optional; `deckId: ''` = matches without a deck). */
export interface HistoryFilter {
  readonly deckId?: string;
  readonly format?: Format;
  readonly result?: GameResult;
  readonly opponentArchetypeId?: string;
  /** Deck revision (card diff) the match was played with; `''` = the deck as saved (no revision). */
  readonly deckRevisionId?: string;
  /** Inclusive ISO date-time bounds on `startedAt`. */
  readonly from?: string;
  readonly to?: string;
}

export const filterMatches = (matches: readonly Match[], filter: HistoryFilter): Match[] =>
  matches.filter(
    (m) =>
      (filter.deckId === undefined || (m.deckId ?? '') === filter.deckId) &&
      (filter.format === undefined || m.format === filter.format) &&
      (filter.result === undefined || m.result === filter.result) &&
      (filter.opponentArchetypeId === undefined || m.opponentArchetypeId === filter.opponentArchetypeId) &&
      (filter.deckRevisionId === undefined || (m.deckRevisionId ?? '') === filter.deckRevisionId) &&
      (filter.from === undefined || m.startedAt >= filter.from) &&
      (filter.to === undefined || m.startedAt <= filter.to),
  );

/** Games won / lost in a match (draws apart). */
export const gameScore = (match: Match): { won: number; lost: number } => ({
  won: match.games.filter((g) => g.result === 'win').length,
  lost: match.games.filter((g) => g.result === 'loss').length,
});

/** A spreadsheet cannot run a cell as a formula: =, +, -, @, tab and CR are neutralised (OWASP CSV injection). */
const csvCell = (value: string): string => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export const CSV_HEADER = [
  'started_at',
  'ended_at',
  'format',
  'deck',
  'opponent_archetype',
  'result',
  'games_won',
  'games_lost',
  'game1_on_the_play',
] as const;

/** Match history as CSV (one row per match); deck names resolved through `deckNames`. */
export const matchesToCsv = (
  matches: readonly Match[],
  deckNames: ReadonlyMap<string, string> = new Map(),
): string =>
  [
    CSV_HEADER.join(','),
    ...matches.map((m) => {
      const { won, lost } = gameScore(m);
      const first = m.games[0];
      return [
        m.startedAt,
        m.endedAt ?? '',
        m.format,
        m.deckId ? (deckNames.get(m.deckId) ?? m.deckId) : '',
        m.opponentArchetypeId ?? '',
        m.result ?? '',
        String(won),
        String(lost),
        first === undefined ? '' : String(first.onThePlay),
      ]
        .map(csvCell)
        .join(',');
    }),
  ].join('\r\n');

/** Local backup file (export / import between browsers). Versioned; rows validated one by one. */
export const BACKUP_APP = 'taplens';
export const BACKUP_VERSION = 1;
const MAX_ROWS = 50_000;

export const BackupEnvelopeSchema = z.strictObject({
  app: z.literal(BACKUP_APP),
  version: z.literal(BACKUP_VERSION),
  exportedAt: z.iso.datetime(),
  matches: z.array(z.unknown()).check(z.maxLength(MAX_ROWS)),
  decks: z.array(z.unknown()).check(z.maxLength(MAX_ROWS)),
});

export interface Backup {
  readonly app: typeof BACKUP_APP;
  readonly version: typeof BACKUP_VERSION;
  readonly exportedAt: string;
  readonly matches: readonly Match[];
  readonly decks: readonly Deck[];
}

export const createBackup = (matches: readonly Match[], decks: readonly Deck[], now: Date): Backup => ({
  app: BACKUP_APP,
  version: BACKUP_VERSION,
  exportedAt: now.toISOString(),
  matches,
  decks,
});

export type BackupParseResult =
  | { readonly ok: true; readonly matches: Match[]; readonly decks: Deck[]; readonly skipped: number }
  | { readonly ok: false; readonly reason: 'not-json' | 'not-a-backup' };

/** Parses a backup file: the envelope must be ours; each row must pass its schema or is skipped. */
export const parseBackup = (text: string): BackupParseResult => {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'not-json' };
  }
  const envelope = BackupEnvelopeSchema.safeParse(raw);
  if (!envelope.success) return { ok: false, reason: 'not-a-backup' };
  let skipped = 0;
  const keep = <T>(rows: readonly unknown[], schema: z.ZodMiniType<T>): T[] =>
    rows.flatMap((row) => {
      const parsed = schema.safeParse(row);
      if (parsed.success) return [parsed.data];
      skipped += 1;
      return [];
    });
  const matches = keep(envelope.data.matches, MatchSchema);
  const decks = keep(envelope.data.decks, DeckSchema);
  return { ok: true, matches, decks, skipped };
};
