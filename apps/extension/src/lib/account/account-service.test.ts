import { describe, expect, it, vi } from 'vitest';
import { AccountService, type Item, type LocalStore } from './account-service';
import type { ApiResult, Cursor, RemoteRow, Session, SupabaseApi, SyncKind } from './supabase-api';

const USER = '00000000-0000-4000-8000-0000000000aa';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const session: Session = {
  accessToken: 'access',
  refreshToken: 'refresh',
  expiresAt: 2_000_000_000,
  userId: USER,
  email: 'player@example.test',
};
const ok = <T>(value: T): ApiResult<T> => ({ ok: true, value });

const item = (initial: unknown = null): Item & { value: unknown } => {
  const it = {
    value: initial,
    getValue: async () => it.value,
    setValue: async (v: unknown) => {
      it.value = v;
    },
  };
  return it;
};

/** In-memory server with the migration's semantics: server-set updated_at, keyset pages, tombstones. */
const fakeServer = () => {
  let clock = 0;
  const rows: Record<SyncKind, Map<string, RemoteRow>> = {
    decks: new Map(),
    guides: new Map(),
    matches: new Map(),
  };
  const api = {
    requestCode: vi.fn(async () => ok(null)),
    verifyCode: vi.fn(async () => ok(session)),
    refresh: vi.fn(async () => ok({ ...session, accessToken: 'refreshed', expiresAt: 2_100_000_000 })),
    signOut: vi.fn(async () => ok(null)),
    deleteAccount: vi.fn(async () => ok(null)),
    push: vi.fn(
      async (
        _s: Session,
        kind: SyncKind,
        batch: ReadonlyArray<{ id: string; payload: unknown; deleted: boolean }>,
      ) => {
        for (const r of batch)
          rows[kind].set(r.id, { ...r, updatedAt: `2026-12-14T10:00:${String(++clock).padStart(2, '0')}Z` });
        return ok(null);
      },
    ),
    pull: vi.fn(async (_s: Session, kind: SyncKind, cursor: Cursor | null) =>
      ok(
        [...rows[kind].values()]
          .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt) || a.id.localeCompare(b.id))
          .filter(
            (r) =>
              !cursor ||
              r.updatedAt > cursor.updatedAt ||
              (r.updatedAt === cursor.updatedAt && r.id > cursor.id),
          ),
      ),
    ),
  };
  return { api, rows };
};

const fakeLocal = (): LocalStore & { data: Record<SyncKind, Map<string, { id: string }>> } => {
  const data: Record<SyncKind, Map<string, { id: string }>> = {
    decks: new Map(),
    guides: new Map(),
    matches: new Map(),
  };
  return {
    data,
    ids: async (kind) => [...data[kind].keys()],
    get: async (kind, rowId) => data[kind].get(rowId),
    put: async (kind, payload) => {
      const row = payload as { id?: unknown };
      if (typeof row?.id !== 'string') throw new Error('invalid');
      data[kind].set(row.id, row as { id: string });
    },
    remove: async (kind, rowId) => {
      data[kind].delete(rowId);
    },
  };
};

const setup = (opts: { consent?: boolean; signedIn?: boolean } = {}) => {
  const server = fakeServer();
  const local = fakeLocal();
  const sessionItem = item(opts.signedIn === false ? null : session);
  const state = item();
  const service = new AccountService({
    api: server.api as unknown as SupabaseApi,
    local,
    session: sessionItem,
    state,
    hasConsent: async () => opts.consent ?? true,
    now: () => new Date('2026-12-14T10:00:00.000Z'),
  });
  return { service, server, local, sessionItem, state };
};

describe('AccountService: sign-in with an e-mail code', () => {
  it('validates input, asks consent first, maps server answers', async () => {
    const { service, server, sessionItem } = setup({ signedIn: false });
    expect(await service.requestCode('not an email')).toBe('invalid-email');
    expect(await service.requestCode(' player@example.test ')).toBe('sent');
    expect(server.api.requestCode).toHaveBeenCalledWith('player@example.test');
    server.api.requestCode.mockResolvedValueOnce({ ok: false, reason: 'http', httpStatus: 429 });
    expect(await service.requestCode('player@example.test')).toBe('rate-limited');
    server.api.requestCode.mockResolvedValueOnce({ ok: false, reason: 'network' });
    expect(await service.requestCode('player@example.test')).toBe('failed');

    expect(await service.verify('player@example.test', '12ab56')).toBe('invalid-code');
    server.api.verifyCode.mockResolvedValueOnce({ ok: false, reason: 'http', httpStatus: 403 });
    expect(await service.verify('player@example.test', '123456')).toBe('invalid-code');
    server.api.verifyCode.mockResolvedValueOnce({ ok: false, reason: 'timeout' });
    expect(await service.verify('player@example.test', '123456')).toBe('failed');
    expect(await service.status()).toEqual({ signedIn: false });
    expect(await service.verify('player@example.test', '123456')).toBe('signed-in');
    expect(sessionItem.value).toEqual(session);
    expect(await service.status()).toEqual({
      signedIn: true,
      email: session.email,
      lastSyncedAt: null,
      pending: 0,
    });
  });

  it('makes no network call without consent (Firefox data collection), fail closed', async () => {
    const { service, server } = setup({ consent: false });
    expect(await service.requestCode('player@example.test')).toBe('no-consent');
    expect(await service.verify('player@example.test', '123456')).toBe('no-consent');
    expect(await service.sync()).toEqual({ status: 'no-consent' });
    expect(server.api.requestCode).not.toHaveBeenCalled();
    expect(server.api.push).not.toHaveBeenCalled();
  });
});

describe('AccountService: sync', () => {
  it('uploads everything local the first time, then only changes, and pulls other devices’ rows', async () => {
    const { service, server, local } = setup();
    local.data.matches.set(id(1), { id: id(1) });
    local.data.decks.set(id(2), { id: id(2) });
    server.rows.guides.set(id(3), {
      id: id(3),
      payload: { id: id(3) },
      deleted: false,
      updatedAt: '2026-12-14T09:00:00Z',
    });

    const first = await service.sync();
    expect(first).toEqual({ status: 'synced', at: '2026-12-14T10:00:00.000Z', skipped: 0 });
    expect([...server.rows.matches.keys()]).toEqual([id(1)]);
    expect([...server.rows.decks.keys()]).toEqual([id(2)]);
    expect(local.data.guides.get(id(3))).toEqual({ id: id(3) });

    server.api.push.mockClear();
    local.data.matches.set(id(4), { id: id(4) });
    await service.markDirty('matches', [id(4)]);
    expect(await service.status()).toMatchObject({ pending: 1 });
    await service.sync();
    expect(server.api.push).toHaveBeenCalledTimes(1);
    expect(server.api.push.mock.calls[0]?.[2]).toEqual([
      { id: id(4), payload: { id: id(4) }, deleted: false },
    ]);
    expect(await service.status()).toMatchObject({ pending: 0, lastSyncedAt: '2026-12-14T10:00:00.000Z' });
  });

  it('sends deletions as tombstones and applies remote ones', async () => {
    const { service, server, local } = setup();
    local.data.decks.set(id(5), { id: id(5) });
    await service.sync();
    local.data.decks.delete(id(5));
    await service.markDirty('decks', [id(5)]);
    await service.sync();
    expect(server.rows.decks.get(id(5))).toMatchObject({ deleted: true, payload: {} });

    local.data.matches.set(id(6), { id: id(6) });
    server.rows.matches.set(id(6), {
      id: id(6),
      payload: {},
      deleted: true,
      updatedAt: '2026-12-14T11:00:00Z',
    });
    await service.sync();
    expect(local.data.matches.has(id(6))).toBe(false);
  });

  it('never overwrites a local change not yet pushed; skips rows it cannot store', async () => {
    const { service, server, local } = setup();
    await service.sync();
    server.api.push.mockResolvedValueOnce({ ok: false, reason: 'network' });
    local.data.decks.set(id(7), { id: id(7), name: 'local' } as { id: string });
    await service.markDirty('decks', [id(7)]);
    server.rows.decks.set(id(7), {
      id: id(7),
      payload: { id: id(7), name: 'remote' },
      deleted: false,
      updatedAt: '2026-12-14T12:00:00Z',
    });
    server.rows.decks.set(id(8), {
      id: id(8),
      payload: { broken: true },
      deleted: false,
      updatedAt: '2026-12-14T12:00:01Z',
    });
    expect(await service.sync()).toEqual({ status: 'failed', reason: 'network' });
    expect(await service.status()).toMatchObject({ pending: 1 }); // still to push
    const result = await service.sync();
    expect(result).toMatchObject({ status: 'synced', skipped: 1 });
    expect(local.data.decks.get(id(7))).toMatchObject({ name: 'local' });
    expect(server.rows.decks.get(id(7))?.payload).toMatchObject({ name: 'local' });
  });

  it('shares one run between concurrent callers and reports pull failures', async () => {
    const { service, server } = setup();
    const [a, b] = await Promise.all([service.sync(), service.sync()]);
    expect(a).toBe(b);
    expect(server.api.pull).toHaveBeenCalledTimes(3);
    server.api.pull.mockResolvedValueOnce({ ok: false, reason: 'http', httpStatus: 500 });
    expect(await service.sync()).toEqual({ status: 'failed', reason: 'http' });
  });

  it('refreshes an expiring token, and signs out locally when the refresh is rejected', async () => {
    const { service, server, sessionItem } = setup();
    sessionItem.value = { ...session, expiresAt: 1_765_706_400 }; // already expired at "now"
    expect(await service.sync()).toMatchObject({ status: 'synced' });
    expect(sessionItem.value).toMatchObject({ accessToken: 'refreshed' });

    sessionItem.value = { ...session, expiresAt: 1 };
    server.api.refresh.mockResolvedValueOnce({ ok: false, reason: 'network' });
    expect(await service.sync()).toEqual({ status: 'signed-out' });
    expect(sessionItem.value).not.toBeNull(); // offline: keep the session for later

    server.api.refresh.mockResolvedValueOnce({ ok: false, reason: 'http', httpStatus: 400 });
    expect(await service.sync()).toEqual({ status: 'signed-out' });
    expect(sessionItem.value).toBeNull();
  });

  it('treats unreadable bookkeeping as a fresh start (idempotent re-upload)', async () => {
    const { service, server, local, state } = setup();
    state.value = { corrupted: true };
    local.data.matches.set(id(9), { id: id(9) });
    await service.sync();
    expect(server.rows.matches.has(id(9))).toBe(true);
  });
});

describe('AccountService: sign-out and account deletion', () => {
  it('signs out (local data stays) and deletes the account server-side', async () => {
    const { service, server, local, sessionItem } = setup();
    local.data.matches.set(id(1), { id: id(1) });
    await service.markDirty('matches', [id(1)]);
    await service.signOut();
    expect(server.api.signOut).toHaveBeenCalledOnce();
    expect(sessionItem.value).toBeNull();
    expect(local.data.matches.size).toBe(1);
    expect(await service.status()).toEqual({ signedIn: false });
    expect(await service.deleteAccount()).toBe('signed-out');

    sessionItem.value = session;
    server.api.deleteAccount.mockResolvedValueOnce({ ok: false, reason: 'network' });
    expect(await service.deleteAccount()).toBe('failed');
    expect(sessionItem.value).not.toBeNull();
    expect(await service.deleteAccount()).toBe('deleted');
    expect(sessionItem.value).toBeNull();
    expect(local.data.matches.size).toBe(1);
  });
});
