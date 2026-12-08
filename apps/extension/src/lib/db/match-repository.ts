import { type Match, MatchSchema } from '@taplens/shared';
import { isQuotaError, StorageFullError } from '../errors';
import type { TapLensDatabase } from './database';

/** Port: the rest of the app depends on this interface, not on Dexie (swap for cloud sync later). */
export interface MatchRepository {
  save(match: Match): Promise<void>;
  get(id: string): Promise<Match | undefined>;
  list(options?: { limit?: number }): Promise<Match[]>;
  count(): Promise<number>;
  remove(id: string): Promise<void>;
}

/** Called for every stored row that no longer satisfies the schema (tampering, old bugs, partial writes). */
export type CorruptRowHandler = (id: unknown, issues: number) => void;

export class DexieMatchRepository implements MatchRepository {
  constructor(
    private readonly db: TapLensDatabase,
    private readonly onCorruptRow: CorruptRowHandler = () => undefined,
  ) {}

  async save(match: Match): Promise<void> {
    // Validate at the persistence boundary: corrupted data never reaches IndexedDB.
    const valid = MatchSchema.parse(match);
    try {
      await this.db.matches.put(valid);
    } catch (error) {
      throw isQuotaError(error) ? new StorageFullError(error) : error;
    }
  }

  async get(id: string): Promise<Match | undefined> {
    const row = await this.db.matches.get(id);
    return row === undefined ? undefined : this.validate(row);
  }

  async list({ limit }: { limit?: number } = {}): Promise<Match[]> {
    const query = this.db.matches.orderBy('startedAt').reverse();
    const rows = await (limit ? query.limit(limit) : query).toArray();
    // Validate on read too: one bad row must never break history or stats for the rest.
    return rows.flatMap((row) => {
      const match = this.validate(row);
      return match ? [match] : [];
    });
  }

  count(): Promise<number> {
    return this.db.matches.count();
  }

  async remove(id: string): Promise<void> {
    await this.db.matches.delete(id);
  }

  private validate(row: unknown): Match | undefined {
    const result = MatchSchema.safeParse(row);
    if (result.success) return result.data;
    this.onCorruptRow((row as { id?: unknown } | null)?.id, result.error.issues.length);
    return undefined;
  }
}
