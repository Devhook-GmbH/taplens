import { describe, expect, it, vi } from 'vitest';
import { decksToRead, markDecksRead, REREAD_AFTER_MS } from './deck-index';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const entry = (n: number, over: Record<string, unknown> = {}) => ({
  id: id(n),
  name: `Deck ${n}`,
  format: 'premodern',
  folder: null,
  cardCount: 75,
  ...over,
});
const memory = (initial: unknown = null) => {
  let value = initial;
  return {
    getValue: vi.fn(async () => value),
    setValue: vi.fn(async (v: unknown) => {
      value = v;
    }),
    get value() {
      return value as Record<string, { readAt: number | null }>;
    },
  };
};

describe('decksToRead / markDecksRead (ADR-0026)', () => {
  it('reads new decks, then only the ones that changed or are a week old', async () => {
    const storage = memory();
    let now = 1_000;
    const deps = { storage, now: () => now };
    expect(await decksToRead([entry(1), entry(2)], deps)).toEqual([id(1), id(2)]);
    // Read failed for 2 (never marked): still to read next time.
    await markDecksRead([id(1), id(9)], deps);
    expect(await decksToRead([entry(1), entry(2)], deps)).toEqual([id(2)]);
    await markDecksRead([id(2)], deps);
    expect(await decksToRead([entry(1), entry(2)], deps)).toEqual([]);
    // Renamed, moved to another format, one card more: read again.
    expect(await decksToRead([entry(1, { name: 'Goblins' }), entry(2, { cardCount: 76 })], deps)).toEqual([
      id(1),
      id(2),
    ]);
    await markDecksRead([id(1), id(2)], deps);
    now += REREAD_AFTER_MS;
    expect(await decksToRead([entry(1), entry(2, { cardCount: 76 })], deps)).toEqual([id(1), id(2)]);
  });

  it('forgets decks gone from the client, caps a request, rejects garbage', async () => {
    const storage = memory();
    const deps = { storage, now: () => 1 };
    await decksToRead([entry(1), entry(2)], deps);
    await decksToRead([entry(2)], deps);
    expect(Object.keys(storage.value)).toEqual([id(2)]);
    const many = Array.from({ length: 80 }, (_, i) => entry(i + 10));
    expect(await decksToRead(many, deps)).toHaveLength(60);
    expect(await decksToRead([{ ...entry(1), id: '../../etc' }], deps)).toEqual([]);
    expect(await decksToRead('nope', deps)).toEqual([]);
  });

  it('survives an unreadable index and a failing storage', async () => {
    const storage = memory({ x: 'corrupt' });
    storage.setValue.mockRejectedValue(new Error('QuotaExceededError'));
    const deps = { storage, now: () => 1 };
    expect(await decksToRead([entry(1)], deps)).toEqual([id(1)]);
    await expect(markDecksRead([id(1)], deps)).resolves.toBeUndefined();
  });
});
