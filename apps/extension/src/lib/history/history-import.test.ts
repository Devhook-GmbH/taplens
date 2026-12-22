import type { Deck, Match } from '@taplens/shared';
import { describe, expect, it, vi } from 'vitest';
import { createHistoryImport, IMPORT_WINDOW_MS, MAX_TOMBSTONES } from './history-import';

/** ADR-0063, background side: only while armed; names become fingerprints at once. */

const slot = (initial: unknown = null) => {
  let value = initial;
  return {
    getValue: async () => value,
    setValue: async (next: unknown) => {
      value = structuredClone(next);
    },
    get: () => value,
  };
};
const row = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  startedAt: '2026-12-20T20:00:00.000Z',
  result: 'win',
  format: 'pauper',
  ranked: true,
  opponent: 'Malpelo96',
  clientDeckId: '00000000-0000-4000-8000-0000000000c1',
  ...over,
});
const synced: Deck = {
  id: '00000000-0000-4000-8000-0000000000d1',
  name: 'Faeries',
  format: 'pauper',
  mainboard: [],
  sideboard: [],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  origin: 'synced',
  external: { source: 'endstep', id: '00000000-0000-4000-8000-0000000000c1' },
};

const setup = () => {
  let now = Date.UTC(2026, 11, 22, 21);
  let id = 0;
  const stored = new Map<string, Match>();
  const state = slot();
  const tombstones = slot([]);
  const keyFor = vi.fn(async (name: string) =>
    name.toLowerCase() === 'malpelo96' ? 'AAAAAAAAAAAAAAAAAAAAAA' : null,
  );
  const changed = vi.fn();
  const history = createHistoryImport({
    state,
    tombstones,
    matches: {
      list: async () => [...stored.values()],
      save: async (m) => {
        stored.set(m.id, m);
      },
    },
    decks: { list: async () => [synced] },
    keyFor,
    now: () => now,
    newId: () => `00000000-0000-4000-8000-${String(++id).padStart(12, '0')}`,
    changed,
  });
  return { history, stored, state, tombstones, keyFor, changed, later: (ms: number) => (now += ms) };
};

describe('history import (background)', () => {
  it('imports nothing unless the player started an import', async () => {
    const { history, stored, keyFor } = setup();
    expect(await history.page({ rows: [row('h-1')], next: 'c2' })).toBe(false);
    expect(stored.size).toBe(0);
    expect(keyFor).not.toHaveBeenCalled(); // not even a fingerprint
  });

  it('adds the page, the opponent as a fingerprint only, the deck by the client’s id; asks for the next page', async () => {
    const { history, stored, state, changed } = setup();
    await history.start();
    expect(await history.page({ rows: [row('h-1'), row('h-2', { opponent: 'Forge AI' })], next: 'c2' })).toBe(
      true,
    );
    const saved = [...stored.values()];
    expect(saved).toHaveLength(2);
    expect(saved[0]).toMatchObject({
      opponentKey: 'AAAAAAAAAAAAAAAAAAAAAA',
      deckId: synced.id,
      origin: 'history',
    });
    expect(saved[1]).toMatchObject({ vsBot: true });
    expect(saved[1]).not.toHaveProperty('opponentKey');
    expect(JSON.stringify(saved)).not.toMatch(/Malpelo|Forge/); // no name is kept
    expect(changed).toHaveBeenCalledWith(saved.map((m) => m.id));
    expect(state.get()).toMatchObject({ read: 2, added: 2, completed: 0, done: false });
    // The last page: done, nothing more asked; a second pass adds nothing.
    expect(await history.page({ rows: [row('h-1')], next: null })).toBe(false);
    expect(state.get()).toMatchObject({ read: 3, added: 2, done: true });
    expect(await history.page({ rows: [row('h-9')], next: 'c3' })).toBe(false);
  });

  it('drops a malformed row alone, and stops once the import window has passed', async () => {
    const { history, stored, later } = setup();
    await history.start();
    await history.page({
      rows: [row('h-1', { userId: 'u-9' }), row('h-2', { result: 'abandoned' }), row('h-3')],
      next: 'c2',
    });
    expect([...stored.values()].map((m) => m.endstepHistoryId)).toEqual(['h-3']);
    later(IMPORT_WINDOW_MS + 1);
    expect(await history.page({ rows: [row('h-4')], next: 'c3' })).toBe(false);
    await history.stop();
    expect(await history.status()).toBeNull();
  });

  it('never brings back a match the player deleted, and keeps a bounded memory of them', async () => {
    const { history, stored, tombstones } = setup();
    await history.start();
    await history.page({ rows: [row('h-1')], next: 'c2' });
    const [imported] = [...stored.values()];
    if (!imported) throw new Error('expected an imported match');
    await history.tombstone(imported);
    stored.clear();
    await history.page({ rows: [row('h-1')], next: 'c2' });
    expect(stored.size).toBe(0);
    await tombstones.setValue(
      Array.from({ length: MAX_TOMBSTONES }, () => ({ startedAt: '2026-01-01T00:00:00.000Z' })),
    );
    await history.tombstone(imported);
    expect((tombstones.get() as unknown[]).length).toBe(MAX_TOMBSTONES);
  });
});
