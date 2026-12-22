import type { Match } from '../schemas/match.ts';

/** A history row as the background has it: the opponent already a fingerprint (ADR-0063). */
export interface ImportRow {
  readonly id: string;
  readonly startedAt: string;
  readonly endedAt?: string | undefined;
  readonly result: 'win' | 'loss' | 'draw';
  readonly format: Match['format'];
  readonly ranked: boolean;
  /** The local deck matching the client's deck id, when there is one. */
  readonly deckId?: string | undefined;
  readonly opponentKey?: string | undefined;
  readonly vsBot?: boolean | undefined;
}

/** What is left of a match the player deleted, so an import never brings it back. */
export interface Tombstone {
  readonly startedAt: string;
  readonly endedAt?: string | undefined;
  readonly result?: Match['result'];
  readonly opponentKey?: string | undefined;
  readonly endstepHistoryId?: string | undefined;
}

/** A recorded match and its history row: started this close at most. */
export const TWIN_WINDOW_MS = 2 * 3_600_000;
/** Without both fingerprints, only this close (and the same result) makes a twin. */
const BLIND_WINDOW_MS = 15 * 60_000;
/** One that ended before the other began is another match (a rematch): a minute for the clocks. */
const CLOCK_SLACK_MS = 60_000;

/** The match an imported row becomes: results only, no games (ADR-0063). */
export const matchFromRow = (row: ImportRow, id: string): Match => ({
  id,
  startedAt: row.startedAt,
  ...(row.endedAt ? { endedAt: row.endedAt } : {}),
  format: row.format,
  ...(row.format === 'other' ? {} : { formatSource: 'protocol' as const }),
  games: [],
  result: row.result,
  ranked: row.ranked,
  ...(row.deckId ? { deckId: row.deckId, deckLink: 'exact' as const } : {}),
  ...(row.vsBot ? { vsBot: true as const } : {}),
  ...(row.opponentKey ? { opponentKey: row.opponentKey } : {}),
  endstepHistoryId: row.id,
  origin: 'history',
});

type Comparable = Pick<Match, 'startedAt' | 'endedAt' | 'result' | 'opponentKey'>;

/** How far apart `row` and `m` started, or null when they cannot be the same match. */
const twinDistance = (row: ImportRow, m: Comparable): number | null => {
  const [a, b] = [Date.parse(row.startedAt), Date.parse(m.startedAt)];
  const distance = Math.abs(a - b);
  if (distance > TWIN_WINDOW_MS) return null;
  const end = (v: string | undefined) => (v ? Date.parse(v) : Number.NaN);
  if (end(row.endedAt) + CLOCK_SLACK_MS < b || end(m.endedAt) + CLOCK_SLACK_MS < a) return null;
  if (m.result && m.result !== row.result) return null;
  if (row.opponentKey && m.opponentKey) return row.opponentKey === m.opponentKey ? distance : null;
  return distance <= BLIND_WINDOW_MS ? distance : null;
};

/**
 * One page of the player's history against what this device holds (ADR-0063):
 *  - a row already imported, or one the player deleted (its tombstone), is skipped;
 *  - a row whose match was recorded here (its "twin": same opponent, same result, started within
 *    TWIN_WINDOW_MS, neither over before the other began; without both fingerprints within
 *    BLIND_WINDOW_MS) completes that match with what it lacks — the history id, ranked, the format,
 *    the opponent, the end — and is not added; each recorded match pairs once, the nearest first;
 *  - every other row is added (`newId` names it).
 */
export const planHistoryImport = (
  rows: readonly ImportRow[],
  existing: readonly Match[],
  tombstones: readonly Tombstone[],
  newId: () => string,
): { add: Match[]; fill: Match[] } => {
  const imported = new Set(existing.flatMap((m) => (m.endstepHistoryId ? [m.endstepHistoryId] : [])));
  for (const t of tombstones) if (t.endstepHistoryId) imported.add(t.endstepHistoryId);
  const recorded = existing.filter((m) => m.origin !== 'history' && !m.endstepHistoryId);
  // Rows still to place: not imported yet, not the twin of a deleted match.
  const fresh: ImportRow[] = [];
  for (const row of rows) {
    if (imported.has(row.id)) continue;
    imported.add(row.id);
    if (tombstones.some((t) => !t.endstepHistoryId && twinDistance(row, t) !== null)) continue;
    fresh.push(row);
  }
  // Every possible pairing, nearest first; each row and each recorded match pairs once.
  const pairs = fresh
    .flatMap((row, i) =>
      recorded.flatMap((m) => {
        const d = twinDistance(row, m);
        return d === null ? [] : [{ i, m, d }];
      }),
    )
    .sort((x, y) => x.d - y.d);
  const twinOf = new Map<number, Match>();
  const used = new Set<string>();
  for (const { i, m } of pairs) {
    if (twinOf.has(i) || used.has(m.id)) continue;
    twinOf.set(i, m);
    used.add(m.id);
  }
  const add: Match[] = [];
  const fill: Match[] = [];
  fresh.forEach((row, i) => {
    const twin = twinOf.get(i);
    if (!twin) {
      add.push(matchFromRow(row, newId()));
      return;
    }
    fill.push({
      ...twin,
      endstepHistoryId: row.id,
      ...(twin.ranked === undefined ? { ranked: row.ranked } : {}),
      ...(twin.format === 'other' && row.format !== 'other'
        ? { format: row.format, formatSource: 'protocol' as const }
        : {}),
      ...(twin.opponentKey || !row.opponentKey ? {} : { opponentKey: row.opponentKey }),
      ...(twin.endedAt || !row.endedAt ? {} : { endedAt: row.endedAt }),
      ...(twin.result ? {} : { result: row.result }),
    });
  });
  return { add, fill };
};
