import { type Deck, type ImportRow, type Match, planHistoryImport, type Tombstone } from '@taplens/shared';
import { API_CONTRACT } from '@taplens/shared/endstep';
import { HistoryRowSchema } from '@taplens/shared/endstep/bridge';
import * as z from 'zod/mini';

/** An import stays armed this long after its last page (the player may page by hand too). */
export const IMPORT_WINDOW_MS = 30 * 60_000;
/** Deleted matches remembered so an import never brings them back. */
export const MAX_TOMBSTONES = 2000;

const StateSchema = z.strictObject({
  until: z.number(),
  read: z.number().check(z.int(), z.gte(0)),
  added: z.number().check(z.int(), z.gte(0)),
  completed: z.number().check(z.int(), z.gte(0)),
  done: z.boolean(),
});
export type ImportStatus = z.infer<typeof StateSchema>;

const TombstoneSchema = z.strictObject({
  startedAt: z.iso.datetime(),
  endedAt: z.optional(z.iso.datetime()),
  result: z.optional(z.enum(['win', 'loss', 'draw'])),
  opponentKey: z.optional(z.string().check(z.regex(/^[A-Za-z0-9_-]{22}$/))),
  endstepHistoryId: z.optional(z.string().check(z.minLength(1), z.maxLength(128))),
});

interface Slot {
  getValue(): Promise<unknown>;
  setValue(value: unknown): Promise<void>;
}

export interface HistoryImportDeps {
  readonly state: Slot;
  readonly tombstones: Slot;
  readonly matches: { list(): Promise<Match[]>; save(match: Match): Promise<void> };
  readonly decks: { list(): Promise<Deck[]> };
  /** The opponent's keyed fingerprint (opponent-key.ts); null for no usable name. */
  readonly keyFor: (name: string) => Promise<string | null>;
  readonly now: () => number;
  readonly newId: () => string;
  /** Matches added or completed: the views refresh. */
  readonly changed: (ids: readonly string[]) => void;
}

/**
 * Import of the player's past matches from the client's history (ADR-0063), background side: armed
 * by the player from the dashboard, fed page by page by the content script, planned by
 * `planHistoryImport` against what this device holds and the matches the player deleted. Each
 * opponent's username becomes its fingerprint as the page arrives and is dropped there.
 */
export const createHistoryImport = (deps: HistoryImportDeps) => {
  const readState = async (): Promise<ImportStatus | null> => {
    const parsed = StateSchema.safeParse(await deps.state.getValue().catch(() => null));
    return parsed.success ? parsed.data : null;
  };
  const readTombstones = async (): Promise<Tombstone[]> => {
    const raw = await deps.tombstones.getValue().catch(() => null);
    return Array.isArray(raw)
      ? raw.flatMap((t) => {
          const parsed = TombstoneSchema.safeParse(t);
          return parsed.success ? [parsed.data] : [];
        })
      : [];
  };

  /** The local deck the client's deck id names (a synced deck that still follows the client). */
  const localDecks = async () => {
    const byClient = new Map<string, string>();
    for (const d of await deps.decks.list())
      if (d.external?.source === 'endstep' && !d.supersededBy) byClient.set(d.external.id, d.id);
    return byClient;
  };

  return {
    /** Arms an import (the dashboard then opens the client's history page). */
    start: () =>
      deps.state.setValue({
        until: deps.now() + IMPORT_WINDOW_MS,
        read: 0,
        added: 0,
        completed: 0,
        done: false,
      }),
    stop: () => deps.state.setValue(null),
    status: readState,

    /** One page of the history; true = the import runs and wants the next page. */
    async page(raw: { rows?: unknown; next?: unknown }): Promise<boolean> {
      const state = await readState();
      if (!state || state.done || state.until < deps.now()) return false;
      const next = typeof raw.next === 'string' && raw.next.length > 0 ? raw.next : null;
      const rows = (Array.isArray(raw.rows) ? raw.rows.slice(0, 100) : []).flatMap((r) => {
        const parsed = HistoryRowSchema.safeParse(r);
        return parsed.success ? [parsed.data] : [];
      });
      const decks = await localDecks();
      const importRows: ImportRow[] = [];
      for (const row of rows) {
        const bot = row.opponent !== undefined && API_CONTRACT.botName.test(row.opponent);
        const opponentKey = row.opponent && !bot ? await deps.keyFor(row.opponent) : null;
        const deckId = row.clientDeckId ? decks.get(row.clientDeckId) : undefined;
        importRows.push({
          id: row.id,
          startedAt: row.startedAt,
          ...(row.endedAt ? { endedAt: row.endedAt } : {}),
          result: row.result,
          format: row.format,
          ranked: row.ranked,
          ...(deckId ? { deckId } : {}),
          ...(opponentKey ? { opponentKey } : {}),
          ...(bot ? { vsBot: true } : {}),
        });
      }
      const plan = planHistoryImport(
        importRows,
        await deps.matches.list(),
        await readTombstones(),
        deps.newId,
      );
      for (const match of [...plan.add, ...plan.fill]) await deps.matches.save(match);
      const ids = [...plan.add, ...plan.fill].map((m) => m.id);
      if (ids.length > 0) deps.changed(ids);
      await deps.state.setValue({
        until: deps.now() + IMPORT_WINDOW_MS,
        read: state.read + rows.length,
        added: state.added + plan.add.length,
        completed: state.completed + plan.fill.length,
        done: next === null,
      });
      return next !== null;
    },

    /** A match the player deletes: an import never brings it back. */
    async tombstone(match: Match): Promise<void> {
      const stone: Tombstone = {
        startedAt: match.startedAt,
        ...(match.endedAt ? { endedAt: match.endedAt } : {}),
        ...(match.result ? { result: match.result } : {}),
        ...(match.opponentKey ? { opponentKey: match.opponentKey } : {}),
        ...(match.endstepHistoryId ? { endstepHistoryId: match.endstepHistoryId } : {}),
      };
      await deps.tombstones.setValue([...(await readTombstones()), stone].slice(-MAX_TOMBSTONES));
    },
  };
};

export type HistoryImport = ReturnType<typeof createHistoryImport>;
