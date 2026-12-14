import { describe, expect, it, vi } from 'vitest';
import { type Session, SupabaseApi } from './supabase-api';

const USER = '00000000-0000-4000-8000-0000000000aa';
const session: Session = {
  accessToken: 'access',
  refreshToken: 'refresh',
  expiresAt: 2_000_000_000,
  userId: USER,
  email: 'player@example.test',
};
const tokens = {
  access_token: 'a2',
  refresh_token: 'r2',
  expires_in: 3600,
  user: { id: USER, email: 'player@example.test' },
};

const json = (body: unknown, status = 200) =>
  new Response(body === null ? '' : JSON.stringify(body), { status });

const api = (respond: (url: string, init: RequestInit) => Response | Promise<Response>) => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return respond(String(input), init ?? {});
  });
  const client = new SupabaseApi({
    url: 'https://project.example.test',
    publishableKey: 'sb_publishable_x',
    fetch: fetch as unknown as typeof globalThis.fetch,
    now: () => 1_000_000_000_000,
  });
  return { client, calls };
};

const headers = (init: RequestInit) => init.headers as Record<string, string>;

describe('SupabaseApi (fetch-only Auth + PostgREST, typed results)', () => {
  it('requests a 6-digit code with the publishable key only, never a cookie', async () => {
    const { client, calls } = api(() => json({}));
    expect(await client.requestCode('player@example.test')).toEqual({ ok: true, value: null });
    const [call] = calls;
    expect(call?.url).toBe('https://project.example.test/auth/v1/otp');
    expect(JSON.parse(String(call?.init.body))).toEqual({ email: 'player@example.test', create_user: true });
    expect(headers(call?.init ?? {})).toEqual({
      apikey: 'sb_publishable_x',
      'content-type': 'application/json',
    });
    expect(call?.init.credentials).toBe('omit');
  });

  it('turns a verified code into a session (expiry computed when absent)', async () => {
    const { client, calls } = api(() => json(tokens));
    expect(await client.verifyCode('player@example.test', '123456')).toEqual({
      ok: true,
      value: {
        accessToken: 'a2',
        refreshToken: 'r2',
        expiresAt: 1_000_003_600,
        userId: USER,
        email: 'player@example.test',
      },
    });
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      type: 'email',
      email: 'player@example.test',
      token: '123456',
    });
    const refreshed = await api(() => json({ ...tokens, expires_at: 1_000_009_999 })).client.refresh('r');
    expect(refreshed.ok && refreshed.value.expiresAt).toBe(1_000_009_999);
  });

  it('reports HTTP errors, malformed bodies, timeouts and network failures without throwing', async () => {
    expect(await api(() => json({ msg: 'expired' }, 403)).client.verifyCode('a@b.test', '000000')).toEqual({
      ok: false,
      reason: 'http',
      httpStatus: 403,
    });
    expect(await api(() => json({ access_token: 'x' })).client.refresh('r')).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(await api(() => new Response('not json')).client.refresh('r')).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(
      await api(() => {
        throw new DOMException('slow', 'TimeoutError');
      }).client.requestCode('a@b.test'),
    ).toEqual({ ok: false, reason: 'timeout' });
    expect(
      await api(() => {
        throw new TypeError('offline');
      }).client.requestCode('a@b.test'),
    ).toEqual({ ok: false, reason: 'network' });
  });

  it('pushes exactly {id, payload, deleted} with the bearer token and merge-duplicates', async () => {
    const { client, calls } = api(() => json(null, 201));
    const rows = [{ id: USER, payload: { id: USER }, deleted: false }];
    expect(await client.push(session, 'matches', rows)).toEqual({ ok: true, value: null });
    const [call] = calls;
    expect(call?.url).toBe('https://project.example.test/rest/v1/synced_matches?on_conflict=user_id,id');
    expect(JSON.parse(String(call?.init.body))).toEqual(rows);
    expect(headers(call?.init ?? {})).toMatchObject({
      authorization: 'Bearer access',
      prefer: 'resolution=merge-duplicates,return=minimal',
    });
  });

  it('pulls one keyset page after the cursor and validates every row', async () => {
    const row = {
      id: USER,
      payload: { id: USER },
      deleted: false,
      updated_at: '2026-12-14T10:00:00.5+00:00',
    };
    const { client, calls } = api(() => json([row]));
    expect(await client.pull(session, 'decks', null)).toEqual({
      ok: true,
      value: [{ id: USER, payload: { id: USER }, deleted: false, updatedAt: row.updated_at }],
    });
    await client.pull(session, 'decks', { updatedAt: row.updated_at, id: USER });
    const url = new URL(calls[1]?.url ?? '');
    expect(url.pathname).toBe('/rest/v1/synced_decks');
    expect(url.searchParams.get('user_id')).toBe(`eq.${USER}`);
    expect(url.searchParams.get('order')).toBe('updated_at.asc,id.asc');
    expect(url.searchParams.get('or')).toBe(
      `(updated_at.gt.${row.updated_at},and(updated_at.eq.${row.updated_at},id.gt.${USER}))`,
    );
    expect(await api(() => json([{ id: 'nope' }])).client.pull(session, 'decks', null)).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });

  it('signs out and deletes the account through the server', async () => {
    const { client, calls } = api(() => json(null, 204));
    expect(await client.signOut(session)).toEqual({ ok: true, value: null });
    expect(await client.deleteAccount(session)).toEqual({ ok: true, value: null });
    expect(calls.map((c) => new URL(c.url).pathname)).toEqual([
      '/auth/v1/logout',
      '/rest/v1/rpc/delete_my_account',
    ]);
  });
});
