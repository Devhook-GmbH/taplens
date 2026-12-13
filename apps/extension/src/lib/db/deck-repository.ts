import { type Deck, DeckSchema } from '@taplens/shared';
import { isQuotaError, StorageFullError } from '../errors';
import type { TapLensDatabase } from './database';
import type { CorruptRowHandler } from './match-repository';

/** Port for decklists (local-first today, the optional sync adapter later). */
export interface DeckRepository {
  save(deck: Deck): Promise<void>;
  get(id: string): Promise<Deck | undefined>;
  list(): Promise<Deck[]>;
  remove(id: string): Promise<void>;
}

export class DexieDeckRepository implements DeckRepository {
  constructor(
    private readonly db: TapLensDatabase,
    private readonly onCorruptRow: CorruptRowHandler = () => undefined,
  ) {}

  async save(deck: Deck): Promise<void> {
    const valid = DeckSchema.parse(deck);
    try {
      await this.db.decks.put(valid);
    } catch (error) {
      throw isQuotaError(error) ? new StorageFullError(error) : error;
    }
  }

  async get(id: string): Promise<Deck | undefined> {
    const row = await this.db.decks.get(id);
    return row === undefined ? undefined : this.validate(row);
  }

  /** Most recently updated first; corrupt rows are skipped and reported, never thrown. */
  async list(): Promise<Deck[]> {
    const rows = await this.db.decks.orderBy('updatedAt').reverse().toArray();
    return rows.flatMap((row) => {
      const deck = this.validate(row);
      return deck ? [deck] : [];
    });
  }

  async remove(id: string): Promise<void> {
    await this.db.decks.delete(id);
  }

  private validate(row: unknown): Deck | undefined {
    const result = DeckSchema.safeParse(row);
    if (result.success) return result.data;
    this.onCorruptRow((row as { id?: unknown } | null)?.id, result.error.issues.length);
    return undefined;
  }
}
