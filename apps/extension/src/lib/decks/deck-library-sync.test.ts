import type { Deck } from '@taplens/shared';
import { describe, expect, it, vi } from 'vitest';
import { TapLensDatabase } from '../db/database';
import { type DeckRepository, DexieDeckRepository } from '../db/deck-repository';
import { StorageFullError } from '../errors';
import { syncDeckLibrary } from './deck-library-sync';

const library = [
  {
    id: 'es-1',
    name: 'Izzet Prowess',
    format: 'modern',
    folder: 'Tournament',
    mainboard: [
      { name: 'Lightning Bolt', count: 4 },
      { name: 'Rift Bolt', count: 4 },
    ],
    sideboard: [{ name: 'Spell Pierce', count: 2 }],
  },
];

const deps = (decks: DeckRepository) => {
  let n = 0;
  return {
    decks,
    now: () => new Date('2026-12-14T10:00:00.000Z'),
    newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  };
};

describe('syncDeckLibrary (background, ADR-0022)', () => {
  it('stores new decks, then records a revision when the client deck changes', async () => {
    const repo = new DexieDeckRepository(new TapLensDatabase(`test-${crypto.randomUUID()}`));
    const d = deps(repo);
    const first = await syncDeckLibrary(library, d);
    expect(first.result).toEqual({ ok: true, created: 1, revised: 0, updated: 0, unchanged: 0 });
    expect(first.savedIds).toHaveLength(1);

    const changed = [
      {
        ...library[0],
        mainboard: [
          { name: 'Lightning Bolt', count: 4 },
          { name: 'Rift Bolt', count: 2 },
          { name: 'Play with Fire', count: 2 },
        ],
      },
    ];
    const second = await syncDeckLibrary(changed, d);
    expect(second.result).toMatchObject({ ok: true, revised: 1 });
    const [deck] = await repo.list();
    expect(deck).toMatchObject({
      origin: 'synced',
      folder: 'Tournament',
      external: { source: 'endstep', id: 'es-1' },
    });
    expect(deck?.revisions?.[0]).toMatchObject({
      added: [{ name: 'Play with Fire', count: 2 }],
      removed: [{ name: 'Rift Bolt', count: 2 }],
    });
    expect((await syncDeckLibrary(changed, d)).result).toMatchObject({ unchanged: 1 });
  });

  it('re-validates the list: anything outside the allow-list is refused whole', async () => {
    const repo = { list: vi.fn(async () => [] as Deck[]), save: vi.fn() } as unknown as DeckRepository;
    for (const raw of [
      [{ ...library[0], ownerId: 'u-1' }],
      [{ ...library[0], format: 'not-a-format' }],
      'not a list',
    ])
      expect(await syncDeckLibrary(raw, deps(repo))).toEqual({
        result: { ok: false, reason: 'invalid' },
        savedIds: [],
      });
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('reports a full storage instead of throwing', async () => {
    const repo = {
      list: async () => [] as Deck[],
      save: async () => {
        throw new StorageFullError();
      },
    } as unknown as DeckRepository;
    expect(await syncDeckLibrary(library, deps(repo))).toEqual({
      result: { ok: false, reason: 'storage' },
      savedIds: [],
    });
  });
});
