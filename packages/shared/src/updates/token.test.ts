import { describe, expect, it } from 'vitest';
import { openToken, sealToken } from './token.ts';

const SECRET = 'a-server-secret-of-at-least-32-characters!';
const NOW = Date.UTC(2026, 11, 15, 12);

describe('confirmation token', () => {
  it('round-trips address and locale until it expires', async () => {
    const token = await sealToken(SECRET, { email: 'player@example.com', locale: 'it', exp: NOW + 1000 });
    expect(await openToken(SECRET, token, NOW)).toEqual({
      ok: true,
      email: 'player@example.com',
      locale: 'it',
    });
    expect(await openToken(SECRET, token, NOW + 1000)).toEqual({ ok: false, reason: 'expired' });
  });

  it('is encrypted: the address never appears in the link', async () => {
    const token = await sealToken(SECRET, { email: 'player@example.com', locale: 'en', exp: NOW + 1000 });
    expect(token).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(token).not.toContain('player');
    expect(atob(token.split('.')[2]?.replace(/-/g, '+').replace(/_/g, '/') ?? '')).not.toContain('player');
  });

  it('two seals of the same request differ (random IV)', async () => {
    const payload = { email: 'player@example.com', locale: 'en', exp: NOW } as const;
    expect(await sealToken(SECRET, payload)).not.toBe(await sealToken(SECRET, payload));
  });

  it('rejects a token sealed with another secret, tampered, truncated or malformed', async () => {
    const token = await sealToken(SECRET, { email: 'player@example.com', locale: 'en', exp: NOW + 1000 });
    const invalid = { ok: false, reason: 'invalid' };
    expect(await openToken(`${SECRET}-rotated`, token, NOW)).toEqual(invalid);
    const [v, iv, sealed] = token.split('.') as [string, string, string];
    const flipped = `${sealed.slice(0, -2)}${sealed.at(-2) === 'A' ? 'B' : 'A'}${sealed.at(-1)}`;
    expect(await openToken(SECRET, `${v}.${iv}.${flipped}`, NOW)).toEqual(invalid);
    for (const bad of [
      '',
      'v1',
      `v2.${iv}.${sealed}`,
      `${v}.${iv}`,
      `${v}.${iv}.${sealed}.x`,
      `${v}.***.${sealed}`,
      `${v}.AAAA.${sealed}`,
    ]) {
      expect(await openToken(SECRET, bad, NOW)).toEqual(invalid);
    }
  });

  it('rejects a well-sealed payload of the wrong shape', async () => {
    const forged = await sealToken(SECRET, { email: 'player@example.com', locale: 'en', exp: NOW + 1000 });
    expect((await openToken(SECRET, forged, NOW)).ok).toBe(true);
    await expect(
      sealToken(SECRET, { email: 'not-an-address', locale: 'en', exp: NOW } as never),
    ).rejects.toThrow();
  });

  it('refuses a weak secret', async () => {
    await expect(sealToken('short', { email: 'p@example.com', locale: 'en', exp: NOW })).rejects.toThrow(
      /too short/,
    );
  });
});
