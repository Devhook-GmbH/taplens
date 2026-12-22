import * as z from 'zod/mini';
import type { Format } from '../schemas/card.ts';
import { type Deck, DeckIdSchema, DeckSchema } from '../schemas/deck.ts';
import { type SideboardGuide, SideboardGuideSchema } from '../schemas/guide.ts';
import { type GameResult, type Match, MatchSchema } from '../schemas/match.ts';
import {
  type CustomArchetype,
  CustomArchetypeSchema,
  customNameKey,
  MAX_CUSTOM_ARCHETYPES,
} from './custom-archetypes.ts';
import { forBackup } from './device-only.ts';

/** Filters of the match history (all optional; `deckId: ''` = matches without a deck). */
export interface HistoryFilter {
  readonly deckId?: string;
  readonly format?: Format;
  readonly result?: GameResult;
  readonly opponentArchetypeId?: string;
  /** Deck revision (card diff) the match was played with; `''` = the deck as saved (no revision). */
  readonly deckRevisionId?: string;
  /** Ranked or casual matches only (ADR-0062); a match whose kind is unknown is in neither. */
  readonly stakes?: 'ranked' | 'casual';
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
      (filter.stakes === undefined || m.ranked === (filter.stakes === 'ranked')) &&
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

/**
 * Local backup file (export / import between browsers). Versioned; rows validated one by one.
 * Version 2 adds the sideboard guides, the deck names typed for unlisted opponents and the active
 * deck; a version 1 file (matches and decks only) still imports.
 */
export const BACKUP_APP = 'taplens';
export const BACKUP_VERSION = 2;
const MAX_ROWS = 50_000;
const Rows = z.array(z.unknown()).check(z.maxLength(MAX_ROWS));

export const BackupEnvelopeSchema = z.strictObject({
  app: z.literal(BACKUP_APP),
  version: z.union([z.literal(1), z.literal(BACKUP_VERSION)]),
  exportedAt: z.iso.datetime(),
  matches: Rows,
  decks: Rows,
  guides: z.optional(Rows),
  customArchetypes: z.optional(Rows),
  /** '' = no active deck. */
  activeDeckId: z.optional(z.string().check(z.maxLength(100))),
});

export interface Backup {
  readonly app: typeof BACKUP_APP;
  readonly version: typeof BACKUP_VERSION;
  readonly exportedAt: string;
  readonly matches: readonly Match[];
  readonly decks: readonly Deck[];
  readonly guides: readonly SideboardGuide[];
  readonly customArchetypes: readonly CustomArchetype[];
  readonly activeDeckId: string;
}

export interface BackupExtras {
  readonly guides?: readonly SideboardGuide[];
  readonly customArchetypes?: readonly CustomArchetype[];
  readonly activeDeckId?: string;
}

export const createBackup = (
  matches: readonly Match[],
  decks: readonly Deck[],
  now: Date,
  extras: BackupExtras = {},
): Backup => ({
  app: BACKUP_APP,
  version: BACKUP_VERSION,
  exportedAt: now.toISOString(),
  // The opponent's fingerprint stays on this device (ADR-0063).
  matches: matches.map(forBackup),
  decks,
  guides: extras.guides ?? [],
  customArchetypes: extras.customArchetypes ?? [],
  activeDeckId: extras.activeDeckId ?? '',
});

export type BackupParseResult =
  | {
      readonly ok: true;
      readonly matches: Match[];
      readonly decks: Deck[];
      readonly guides: SideboardGuide[];
      readonly customArchetypes: CustomArchetype[];
      /** The deck that was active, when the file names a valid one. */
      readonly activeDeckId: string | undefined;
      readonly skipped: number;
    }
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
  const keep = <T>(rows: readonly unknown[] | undefined, schema: z.ZodMiniType<T>): T[] =>
    (rows ?? []).flatMap((row) => {
      const parsed = schema.safeParse(row);
      if (parsed.success) return [parsed.data];
      skipped += 1;
      return [];
    });
  const matches = keep(envelope.data.matches, MatchSchema);
  const decks = keep(envelope.data.decks, DeckSchema);
  const guides = keep(envelope.data.guides, SideboardGuideSchema);
  const customArchetypes = keep(envelope.data.customArchetypes, CustomArchetypeSchema);
  const active = DeckIdSchema.safeParse(envelope.data.activeDeckId);
  return {
    ok: true,
    matches,
    decks,
    guides,
    customArchetypes,
    activeDeckId: active.success ? active.data : undefined,
    skipped,
  };
};

/**
 * Adds a backup's custom deck names to this device's list. Same id: the local name stays (it may
 * have been renamed here since). Same name in the same format under another id: the local one is
 * kept and `remap` sends the imported id to it, so the imported matches and guides join it instead
 * of making a twin. Past `MAX_CUSTOM_ARCHETYPES` a name is skipped (its matches keep their id).
 */
export const mergeCustomArchetypes = (
  local: readonly CustomArchetype[],
  imported: readonly CustomArchetype[],
): { list: CustomArchetype[]; remap: Map<string, string>; added: number; skipped: number } => {
  // The comparison the pickers use (case, spacing, accents and dash styles aside).
  const key = (a: CustomArchetype) => `${a.format} ${customNameKey(a.name)}`;
  const list = [...local];
  const remap = new Map<string, string>();
  let skipped = 0;
  for (const a of imported) {
    if (list.some((l) => l.id === a.id)) continue;
    const twin = list.find((l) => key(l) === key(a));
    if (twin) remap.set(a.id, twin.id);
    else if (list.length >= MAX_CUSTOM_ARCHETYPES) skipped += 1;
    else list.push(a);
  }
  return { list, remap, added: list.length - local.length, skipped };
};
