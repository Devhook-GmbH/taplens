import type { SideboardGuide } from '@taplens/shared';
import { describe, expect, it, vi } from 'vitest';
import { StorageFullError } from '../errors';
import { TapLensDatabase } from './database';
import { DexieGuideRepository } from './guide-repository';

const deckId = '00000000-0000-4000-8000-0000000000d1';
const guide = (archetype: string, overrides: Partial<SideboardGuide> = {}): SideboardGuide => ({
  id: crypto.randomUUID(),
  deckId,
  opponentArchetypeId: archetype,
  plan: { in: [{ name: 'Pyroblast', count: 2 }], out: [{ name: 'Lava Spike', count: 2 }] },
  notes: '',
  updatedAt: '2026-12-13T22:00:00.000Z',
  ...overrides,
});

describe('DexieGuideRepository (schema v3)', () => {
  it('keeps one guide per deck × archetype (saving again replaces it, same id)', async () => {
    const repo = new DexieGuideRepository(new TapLensDatabase(`test-${crypto.randomUUID()}`));
    const first = await repo.save(guide('pauper-affinity'));
    const second = await repo.save(guide('pauper-affinity', { notes: 'Keep Pyroblast for Thoughtcast' }));
    expect(second.id).toBe(first.id);
    await repo.save(guide('pauper-burn'));
    const listed = await repo.listForDeck(deckId);
    expect(listed.map((g) => [g.opponentArchetypeId, g.notes])).toEqual([
      ['pauper-affinity', 'Keep Pyroblast for Thoughtcast'],
      ['pauper-burn', ''],
    ]);
    expect(await repo.find(deckId, 'pauper-burn')).toMatchObject({ opponentArchetypeId: 'pauper-burn' });
    await repo.remove(first.id);
    expect(await repo.find(deckId, 'pauper-affinity')).toBeUndefined();
    await repo.removeForDeck(deckId);
    expect(await repo.listForDeck(deckId)).toEqual([]);
  });

  it('replaces the guide of a deck × archetype with a synced one, keeping the synced id', async () => {
    const repo = new DexieGuideRepository(new TapLensDatabase(`test-${crypto.randomUUID()}`));
    const local = await repo.save(guide('pauper-affinity'));
    const synced = guide('pauper-affinity', { notes: 'from another device' });
    await repo.replace(synced);
    expect(await repo.get(local.id)).toBeUndefined();
    expect(await repo.get(synced.id)).toEqual(synced);
    await repo.replace({ ...synced, notes: 'edited' }); // same id: updated in place
    expect((await repo.listAll()).map((g) => [g.id, g.notes])).toEqual([[synced.id, 'edited']]);
    await expect(repo.replace(guide(''))).rejects.toThrow();
  });

  it('rejects invalid guides and skips corrupt rows, reporting them', async () => {
    const db = new TapLensDatabase(`test-${crypto.randomUUID()}`);
    const onCorrupt = vi.fn();
    const repo = new DexieGuideRepository(db, onCorrupt);
    await expect(repo.save(guide('', {}))).rejects.toThrow();
    await db.guides.put({ id: 'bad', deckId, opponentArchetypeId: 'x' } as unknown as SideboardGuide);
    expect(await repo.listForDeck(deckId)).toEqual([]);
    expect(await repo.find(deckId, 'x')).toBeUndefined();
    expect(onCorrupt).toHaveBeenCalledWith('bad', expect.any(Number));
  });

  it('saves an import in one transaction: existing ids kept, all or nothing (ADR-0066)', async () => {
    const db = new TapLensDatabase(`test-${crypto.randomUUID()}`);
    const repo = new DexieGuideRepository(db);
    const kept = await repo.save(guide('pauper-affinity'));
    const other = await repo.save(
      guide('pauper-affinity', { deckId: '00000000-0000-4000-8000-0000000000d2' }),
    );
    const saved = await repo.saveMany([
      guide('pauper-affinity', { notes: 'imported' }),
      guide('pauper-burn', { notes: 'new' }),
    ]);
    expect(saved[0]?.id).toBe(kept.id);
    expect((await repo.listForDeck(deckId)).map((g) => [g.opponentArchetypeId, g.notes])).toEqual([
      ['pauper-affinity', 'imported'],
      ['pauper-burn', 'new'],
    ]);
    // Another deck's guide for the same archetype is untouched.
    expect(await repo.get(other.id)).toMatchObject({ notes: '' });

    // One invalid guide: nothing of the batch is written.
    await expect(
      repo.saveMany([guide('pauper-elves', { notes: 'x' }), guide('', { notes: 'invalid' })]),
    ).rejects.toThrow();
    expect(await repo.find(deckId, 'pauper-elves')).toBeUndefined();

    // A full disk: StorageFullError, and nothing written either.
    vi.spyOn(db.guides, 'bulkPut').mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'));
    await expect(repo.saveMany([guide('pauper-elves')])).rejects.toBeInstanceOf(StorageFullError);
    expect(await repo.find(deckId, 'pauper-elves')).toBeUndefined();
  });
});
