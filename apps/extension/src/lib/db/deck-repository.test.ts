import type { Deck } from '@taplens/shared';
import { describe, expect, it, vi } from 'vitest';
import { TapLensDatabase } from './database';
import { DexieDeckRepository } from './deck-repository';

const deck = (updatedAt: string, overrides: Partial<Deck> = {}): Deck => ({
  id: crypto.randomUUID(),
  name: 'Burn',
  format: 'modern',
  mainboard: [{ name: 'Lightning Bolt', count: 4 }],
  sideboard: [],
  createdAt: updatedAt,
  updatedAt,
  ...overrides,
});

describe('DexieDeckRepository (schema v2)', () => {
  it('saves, reads, lists most recently updated first and removes', async () => {
    const repo = new DexieDeckRepository(new TapLensDatabase(`test-${crypto.randomUUID()}`));
    const older = deck('2026-12-01T10:00:00.000Z');
    const newer = deck('2026-12-02T10:00:00.000Z', { name: 'Tron' });
    await repo.save(older);
    await repo.save(newer);
    expect((await repo.list()).map((d) => d.name)).toEqual(['Tron', 'Burn']);
    expect(await repo.get(older.id)).toEqual(older);
    await repo.remove(older.id);
    expect(await repo.get(older.id)).toBeUndefined();
  });

  it('refuses invalid decks at the boundary and skips corrupt stored rows, reporting them', async () => {
    const db = new TapLensDatabase(`test-${crypto.randomUUID()}`);
    const onCorrupt = vi.fn();
    const repo = new DexieDeckRepository(db, onCorrupt);
    await expect(repo.save({ ...deck('2026-12-01T10:00:00.000Z'), name: '' })).rejects.toThrow();
    await db.decks.put({ id: 'bad', name: 'x', updatedAt: '2026-12-03T00:00:00.000Z' } as unknown as Deck);
    const good = deck('2026-12-01T10:00:00.000Z');
    await repo.save(good);
    expect(await repo.list()).toEqual([good]);
    expect(await repo.get('bad')).toBeUndefined();
    expect(onCorrupt).toHaveBeenCalledWith('bad', expect.any(Number));
  });

  it('upgrades a v1 database without touching existing matches', async () => {
    const name = `test-${crypto.randomUUID()}`;
    const { default: Dexie } = await import('dexie');
    const v1 = new Dexie(name);
    v1.version(1).stores({
      matches: 'id, startedAt, deckId, opponentArchetypeId, format',
      diagnostics: '++id, ts, level',
    });
    await v1
      .table('matches')
      .put({ id: 'm1', startedAt: '2026-12-01T00:00:00.000Z', format: 'modern', games: [] });
    v1.close();
    const db = new TapLensDatabase(name);
    expect(await db.matches.get('m1')).toMatchObject({ id: 'm1' });
    expect(await db.decks.count()).toBe(0);
  });
});
