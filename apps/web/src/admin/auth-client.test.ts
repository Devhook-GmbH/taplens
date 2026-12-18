import { describe, expect, it, vi } from 'vitest';
import { AuthClient, SESSION_STORAGE_KEY } from './auth-client';

const memoryStorage = (initial: Record<string, string> = {}) => {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => void data.set(key, value)),
    removeItem: vi.fn((key: string) => void data.delete(key)),
  };
};

const tokenResponse = (
  access = 'access-1',
  refresh = 'refresh-1',
  appMetadata: Record<string, unknown> = { provider: 'email', role: 'admin' },
) =>
  new Response(
    JSON.stringify({
      access_token: access,
      refresh_token: refresh,
      expires_in: 3600,
      user: { email: 'ops@x.io', app_metadata: appMetadata },
    }),
    { status: 200 },
  );

const setup = (fetchImpl: typeof fetch, storage = memoryStorage(), now = 1_000_000) => ({
  storage,
  auth: new AuthClient({
    supabaseUrl: 'https://db.example.test',
    publishableKey: 'sb_publishable_test',
    storage,
    fetch: fetchImpl,
    now: () => now,
    timeoutMs: 20,
  }),
});

describe('AuthClient', () => {
  it('signs in with a password grant and persists the session', async () => {
    const fetchMock = vi.fn(async () => tokenResponse());
    const { auth, storage } = setup(fetchMock);
    const result = await auth.signIn('ops@x.io', 'pw');
    expect(result).toEqual({
      ok: true,
      session: {
        accessToken: 'access-1',
        refreshToken: 'refresh-1',
        expiresAt: 1_000_000 + 3_600_000,
        email: 'ops@x.io',
        role: 'admin',
      },
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://db.example.test/auth/v1/token?grant_type=password');
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit' });
    expect(init.headers).toMatchObject({ apikey: 'sb_publishable_test' });
    expect(JSON.parse(storage.data.get(SESSION_STORAGE_KEY) ?? '{}')).toMatchObject({
      accessToken: 'access-1',
    });
    expect(await auth.accessToken()).toBe('access-1');
  });

  it.each([
    [
      'wrong credentials',
      async () => new Response('{"error":"invalid_grant"}', { status: 400 }),
      'invalid-credentials',
    ],
    ['a server error', async () => new Response('', { status: 502 }), 'http'],
    ['an unexpected body', async () => new Response('{"nope":true}', { status: 200 }), 'invalid-response'],
    ['a non-JSON body', async () => new Response('<html>', { status: 200 }), 'invalid-response'],
    ['a network error', () => Promise.reject(new TypeError('Failed to fetch')), 'network'],
  ] as const)('reports %s as a typed failure', async (_name, impl, reason) => {
    const { auth, storage } = setup(vi.fn(impl) as unknown as typeof fetch);
    expect(await auth.signIn('ops@x.io', 'pw')).toEqual({ ok: false, reason });
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it.each([
    ['no role', { provider: 'email' }, null],
    ['another role', { role: 'support' }, 'support'],
    ['a non-string role', { role: ['admin'] }, null],
  ])('records %s as a non-admin hint (fail closed)', async (_name, appMetadata, expected) => {
    const { auth } = setup(vi.fn(async () => tokenResponse('a', 'r', appMetadata)));
    const result = await auth.signIn('ops@x.io', 'pw');
    expect(result.ok && result.session.role).toBe(expected);
    expect(auth.session()?.role).not.toBe('admin');
  });

  it('takes the role from the refresh response, so a revoked role does not survive a refresh', async () => {
    const stored = { accessToken: 'old', refreshToken: 'r', expiresAt: 1, email: 'ops@x.io', role: 'admin' };
    const { auth } = setup(
      vi.fn(async () => tokenResponse('fresh', 'r2', { provider: 'email' })),
      memoryStorage({ [SESSION_STORAGE_KEY]: JSON.stringify(stored) }),
    );
    expect(await auth.accessToken()).toBe('fresh');
    expect(auth.session()?.role).toBeNull();
  });

  it('reports timeouts', async () => {
    const hang = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
        ),
    );
    const { auth } = setup(hang as unknown as typeof fetch);
    expect(await auth.signIn('ops@x.io', 'pw')).toEqual({ ok: false, reason: 'timeout' });
  });

  it('refreshes a token about to expire, once, even for concurrent callers', async () => {
    const stored = {
      accessToken: 'old',
      refreshToken: 'r-old',
      expiresAt: 1_000_000 + 30_000,
      email: 'ops@x.io',
      role: 'admin',
    };
    const fetchMock = vi.fn(async () => tokenResponse('fresh', 'r-new'));
    const { auth, storage } = setup(
      fetchMock,
      memoryStorage({ [SESSION_STORAGE_KEY]: JSON.stringify(stored) }),
    );
    const [a, b] = await Promise.all([auth.accessToken(), auth.accessToken()]);
    expect([a, b]).toEqual(['fresh', 'fresh']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String((fetchMock.mock.calls as unknown[][])[0]?.[0])).toContain('grant_type=refresh_token');
    expect(JSON.parse(storage.data.get(SESSION_STORAGE_KEY) ?? '{}')).toMatchObject({
      refreshToken: 'r-new',
    });
  });

  it('keeps the known e-mail when the refresh response omits the user', async () => {
    const stored = { accessToken: 'old', refreshToken: 'r', expiresAt: 1, email: 'ops@x.io', role: null };
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ access_token: 'a', refresh_token: 'b', expires_in: 60 }), {
          status: 200,
        }),
    );
    const { auth } = setup(fetchMock, memoryStorage({ [SESSION_STORAGE_KEY]: JSON.stringify(stored) }));
    await auth.accessToken();
    expect(auth.session()?.email).toBe('ops@x.io');
  });

  it('drops the session when the refresh token was revoked', async () => {
    const stored = { accessToken: 'old', refreshToken: 'r', expiresAt: 1, email: null, role: null };
    const { auth, storage } = setup(
      vi.fn(async () => new Response('', { status: 400 })),
      memoryStorage({ [SESSION_STORAGE_KEY]: JSON.stringify(stored) }),
    );
    expect(await auth.accessToken()).toBeNull();
    expect(storage.data.has(SESSION_STORAGE_KEY)).toBe(false);
    expect(auth.session()).toBeNull();
  });

  it.each([
    ['invalid JSON', '{not json'],
    ['a legacy shape', JSON.stringify({ token: 'x' })],
    [
      'no role (stored before the role hint existed)',
      JSON.stringify({ accessToken: 'a', refreshToken: 'r', expiresAt: 1, email: 'ops@x.io' }),
    ],
  ])('discards a stored session with %s', async (_name, raw) => {
    const { auth, storage } = setup(vi.fn(), memoryStorage({ [SESSION_STORAGE_KEY]: raw }));
    expect(auth.session()).toBeNull();
    expect(await auth.accessToken()).toBeNull();
    expect(storage.data.has(SESSION_STORAGE_KEY)).toBe(false);
  });

  it('keeps working in memory when storage is unavailable', async () => {
    const broken = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {
        throw new Error('SecurityError');
      },
    };
    const auth = new AuthClient({
      supabaseUrl: 'https://db.example.test',
      publishableKey: 'k',
      storage: broken,
      fetch: vi.fn(async () => tokenResponse()) as unknown as typeof fetch,
    });
    expect(auth.session()).toBeNull();
    await auth.signIn('ops@x.io', 'pw');
    expect(await auth.accessToken()).toBe('access-1');
    await auth.signOut();
    expect(auth.session()).toBeNull();
  });

  it('signs out locally even when the logout call fails', async () => {
    const fetchMock = vi.fn(async () => tokenResponse());
    const { auth, storage } = setup(fetchMock);
    await auth.signIn('ops@x.io', 'pw');
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    await auth.signOut();
    expect(String((fetchMock.mock.calls as unknown[][])[1]?.[0])).toBe(
      'https://db.example.test/auth/v1/logout',
    );
    expect(storage.data.has(SESSION_STORAGE_KEY)).toBe(false);
    expect(await auth.accessToken()).toBeNull();
    await auth.signOut(); // no session: no network call
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
