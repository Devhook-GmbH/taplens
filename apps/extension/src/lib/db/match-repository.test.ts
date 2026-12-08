import type { Match } from '@taplens/shared';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { StorageFullError } from '../errors';
import { TapLensDatabase } from './database';
import { type CorruptRowHandler, DexieMatchRepository } from './match-repository';

const match = (startedAt: string, overrides: Partial<Match> = {}): Match => ({
  id: crypto.randomUUID(),
  startedAt,
  format: 'modern',
  games: [],
  ...overrides,
});

describe('DexieMatchRepository', () => {
  let db: TapLensDatabase;
  let onCorrupt: Mock<CorruptRowHandler>;
  let repo: DexieMatchRepository;

  beforeEach(() => {
    db = new TapLensDatabase(`test-${crypto.randomUUID()}`);
    onCorrupt = vi.fn<CorruptRowHandler>();
    repo = new DexieMatchRepository(db, onCorrupt);
  });

  it('saves, reads, lists newest first, counts and removes', async () => {
    const older = match('2026-12-01T10:00:00.000Z');
    const newer = match('2026-12-02T10:00:00.000Z', { result: 'win' });
    await repo.save(older);
    await repo.save(newer);

    expect(await repo.get(newer.id)).toEqual(newer);
    expect(await repo.get(crypto.randomUUID())).toBeUndefined();
    expect((await repo.list()).map((m) => m.id)).toEqual([newer.id, older.id]);
    expect(await repo.list({ limit: 1 })).toHaveLength(1);
    expect(await repo.count()).toBe(2);

    await repo.remove(older.id);
    expect(await repo.count()).toBe(1);
  });

  it('rejects invalid data at the persistence boundary', async () => {
    await expect(
      repo.save({ ...match('2026-12-01T10:00:00.000Z'), format: 'nope' } as never),
    ).rejects.toThrow();
    await expect(
      repo.save({ ...match('2026-12-01T10:00:00.000Z'), username: 'x' } as never),
    ).rejects.toThrow();
    expect(await repo.count()).toBe(0);
  });

  describe('corrupted rows already in IndexedDB', () => {
    it('skips them in list() and get(), reporting each one, without losing valid rows', async () => {
      const valid = match('2026-12-02T10:00:00.000Z', { result: 'win' });
      await repo.save(valid);
      // Bypass the repository: simulate tampering, an old buggy build or a partial write.
      await db.matches.put({
        id: 'corrupt-1',
        startedAt: '2026-12-01T10:00:00.000Z',
        format: 'nope',
      } as never);
      await db.matches.put({ id: 'corrupt-2', startedAt: 'not-a-date', games: 'x' } as never);

      expect((await repo.list()).map((m) => m.id)).toEqual([valid.id]);
      expect(await repo.get('corrupt-1')).toBeUndefined();
      expect(onCorrupt).toHaveBeenCalledWith('corrupt-1', expect.any(Number));
      expect(onCorrupt).toHaveBeenCalledWith('corrupt-2', expect.any(Number));
    });

    it('works with the default (silent) corrupt-row handler', async () => {
      const silent = new DexieMatchRepository(db);
      await db.matches.put({ id: 'corrupt', startedAt: '2026-12-01T10:00:00.000Z' } as never);
      expect(await silent.list()).toEqual([]);
    });
  });

  describe('storage failures', () => {
    it('maps a quota error to StorageFullError', async () => {
      vi.spyOn(db.matches, 'put').mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'));
      await expect(repo.save(match('2026-12-01T10:00:00.000Z'))).rejects.toBeInstanceOf(StorageFullError);
    });

    it('rethrows other storage errors unchanged', async () => {
      const failure = Object.assign(new Error('closed'), { name: 'DatabaseClosedError' });
      vi.spyOn(db.matches, 'put').mockRejectedValueOnce(failure);
      await expect(repo.save(match('2026-12-01T10:00:00.000Z'))).rejects.toBe(failure);
    });
  });
});
