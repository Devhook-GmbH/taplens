import { webcrypto } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createOpponentKeys, normalizeUsername } from './opponent-key';

/** ADR-0063: a keyed fingerprint of the opponent's username, never the name. */

const device = () => {
  let stored: unknown = null;
  const save = vi.fn(async (key: string) => {
    stored = key;
  });
  const keys = createOpponentKeys({ load: async () => stored, save, crypto: webcrypto as unknown as Crypto });
  return { keys, save, stored: () => stored };
};

describe('opponent fingerprints', () => {
  it('the same opponent, however spelt, always gets the same 22-character fingerprint here', async () => {
    const { keys } = device();
    const a = await keys.keyFor('Malpelo96');
    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(await keys.keyFor('  malpelo96 ')).toBe(a);
    expect(await keys.keyFor('Ｍalpelo96')).toBe(a); // full-width letter, NFKC
    expect(await keys.keyFor('Malpelo97')).not.toBe(a);
  });

  it('another device (another key) gives another fingerprint: it means nothing elsewhere', async () => {
    expect(await device().keys.keyFor('Malpelo96')).not.toBe(await device().keys.keyFor('Malpelo96'));
  });

  it('creates the device key once, keeps only the key, and never the name', async () => {
    const { keys, save, stored } = device();
    await keys.keyFor('Malpelo96');
    await keys.keyFor('Someone Else');
    expect(save).toHaveBeenCalledOnce();
    expect(String(stored())).toMatch(/^[A-Za-z0-9+/]{43}=$/); // 32 random bytes
    expect(String(stored()).toLowerCase()).not.toContain('malpelo');
  });

  it('gives none for a bot, an empty or a too long name, or no text at all', async () => {
    const { keys, save } = device();
    for (const name of ['Forge AI', 'Bot (Pauper)', '', '   ', 'x'.repeat(65), 42, null])
      expect(await keys.keyFor(name)).toBeNull();
    expect(save).not.toHaveBeenCalled();
    expect(normalizeUsername(' Ann ')).toBe('ann');
  });

  it('tries again when the stored key could not be read', async () => {
    let fail = true;
    const keys = createOpponentKeys({
      load: async () => {
        if (fail) throw new Error('storage');
        return null;
      },
      save: async () => undefined,
      crypto: webcrypto as unknown as Crypto,
    });
    await expect(keys.keyFor('Ann')).rejects.toThrow('storage');
    fail = false;
    expect(await keys.keyFor('Ann')).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });
});
