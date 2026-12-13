import { type SideboardGuide, SideboardGuideSchema } from '@taplens/shared';
import { isQuotaError, StorageFullError } from '../errors';
import type { TapLensDatabase } from './database';
import type { CorruptRowHandler } from './match-repository';

/** Sideboard guides (Step 4): one per deck × opponent archetype, validated on save and on read. */
export class DexieGuideRepository {
  constructor(
    private readonly db: TapLensDatabase,
    private readonly onCorruptRow: CorruptRowHandler = () => undefined,
  ) {}

  /** Saves the guide, replacing the existing one for the same deck × archetype. */
  async save(guide: SideboardGuide): Promise<SideboardGuide> {
    const valid = SideboardGuideSchema.parse(guide);
    try {
      return await this.db.transaction('rw', this.db.guides, async () => {
        const existing = await this.db.guides
          .where('[deckId+opponentArchetypeId]')
          .equals([valid.deckId, valid.opponentArchetypeId])
          .first();
        const row = existing ? { ...valid, id: existing.id } : valid;
        await this.db.guides.put(row);
        return row;
      });
    } catch (error) {
      throw isQuotaError(error) ? new StorageFullError(error) : error;
    }
  }

  async listForDeck(deckId: string): Promise<SideboardGuide[]> {
    const rows = await this.db.guides.where('deckId').equals(deckId).toArray();
    return rows
      .flatMap((row) => this.validate(row) ?? [])
      .sort((a, b) => a.opponentArchetypeId.localeCompare(b.opponentArchetypeId));
  }

  async find(deckId: string, opponentArchetypeId: string): Promise<SideboardGuide | undefined> {
    const row = await this.db.guides
      .where('[deckId+opponentArchetypeId]')
      .equals([deckId, opponentArchetypeId])
      .first();
    return row === undefined ? undefined : this.validate(row);
  }

  async remove(id: string): Promise<void> {
    await this.db.guides.delete(id);
  }

  async removeForDeck(deckId: string): Promise<void> {
    await this.db.guides.where('deckId').equals(deckId).delete();
  }

  private validate(row: unknown): SideboardGuide | undefined {
    const result = SideboardGuideSchema.safeParse(row);
    if (result.success) return result.data;
    this.onCorruptRow((row as { id?: unknown } | null)?.id, result.error.issues.length);
    return undefined;
  }
}
