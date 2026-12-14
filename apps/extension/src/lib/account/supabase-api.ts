import * as z from 'zod/mini';

/**
 * Minimal Supabase client for the optional account (Step 6, ADR-0017): Auth (GoTrue) e-mail OTP and
 * PostgREST, over `fetch` — no supabase-js (bundle budget). Runs in the background only. Every
 * response is validated before use; nothing here throws: results are typed, network and HTTP
 * errors included. Never logs bodies, tokens or e-mail addresses.
 */

export interface Session {
  readonly accessToken: string;
  readonly refreshToken: string;
  /** Expiry of the access token, epoch seconds. */
  readonly expiresAt: number;
  readonly userId: string;
  readonly email: string;
}

export const SessionSchema = z.strictObject({
  accessToken: z.string().check(z.minLength(1)),
  refreshToken: z.string().check(z.minLength(1)),
  expiresAt: z.number().check(z.int(), z.positive()),
  userId: z.uuid(),
  email: z.email(),
});

const TokenResponseSchema = z.object({
  access_token: z.string().check(z.minLength(1)),
  refresh_token: z.string().check(z.minLength(1)),
  expires_in: z.number().check(z.positive()),
  expires_at: z.optional(z.number().check(z.int(), z.positive())),
  user: z.object({ id: z.uuid(), email: z.email() }),
});

export const SYNC_KINDS = ['decks', 'guides', 'matches'] as const;
export type SyncKind = (typeof SYNC_KINDS)[number];

export interface RemoteRow {
  readonly id: string;
  readonly payload: unknown;
  readonly deleted: boolean;
  readonly updatedAt: string;
}
const RemoteRowsSchema = z.array(
  z.object({
    id: z.uuid(),
    payload: z.unknown(),
    deleted: z.boolean(),
    updated_at: z.string().check(z.minLength(1)),
  }),
);

export interface Cursor {
  readonly updatedAt: string;
  readonly id: string;
}

export type ApiFailure = {
  readonly ok: false;
  readonly reason: 'network' | 'timeout' | 'http' | 'invalid';
  readonly httpStatus?: number;
};
export type ApiResult<T> = { readonly ok: true; readonly value: T } | ApiFailure;

export interface SupabaseApiDeps {
  /** Project URL (validated env), e.g. https://<ref>.supabase.co — no trailing slash. */
  readonly url: string;
  /** Publishable key (public by design; data is protected by RLS). */
  readonly publishableKey: string;
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
  readonly now?: () => number;
}

export const PAGE_SIZE = 200;

/** Returned by a response reader when the body does not have the expected shape. */
const INVALID = Symbol('invalid');

export class SupabaseApi {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly now: () => number;

  constructor(private readonly deps: SupabaseApiDeps) {
    this.fetchImpl = deps.fetch ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = deps.timeoutMs ?? 10_000;
    this.now = deps.now ?? (() => Date.now());
  }

  /** Sends a 6-digit sign-in code by e-mail (creates the account on first use). */
  requestCode(email: string): Promise<ApiResult<null>> {
    return this.call('/auth/v1/otp', { method: 'POST', body: { email, create_user: true } }, () => null);
  }

  verifyCode(email: string, code: string): Promise<ApiResult<Session>> {
    return this.call(
      '/auth/v1/verify',
      { method: 'POST', body: { type: 'email', email, token: code } },
      (json) => this.toSession(json),
    );
  }

  refresh(refreshToken: string): Promise<ApiResult<Session>> {
    return this.call(
      '/auth/v1/token?grant_type=refresh_token',
      { method: 'POST', body: { refresh_token: refreshToken } },
      (json) => this.toSession(json),
    );
  }

  signOut(session: Session): Promise<ApiResult<null>> {
    return this.call('/auth/v1/logout', { method: 'POST', token: session.accessToken }, () => null);
  }

  /** Upserts rows (body exactly {id, payload, deleted}: user_id and updated_at are set by the server). */
  push(
    session: Session,
    kind: SyncKind,
    rows: ReadonlyArray<{ id: string; payload: unknown; deleted: boolean }>,
  ): Promise<ApiResult<null>> {
    return this.call(
      `/rest/v1/synced_${kind}?on_conflict=user_id,id`,
      {
        method: 'POST',
        token: session.accessToken,
        body: rows,
        prefer: 'resolution=merge-duplicates,return=minimal',
      },
      () => null,
    );
  }

  /** One page of rows changed after the cursor, oldest first (keyset on updated_at, id). */
  pull(session: Session, kind: SyncKind, cursor: Cursor | null): Promise<ApiResult<RemoteRow[]>> {
    const query = new URLSearchParams({
      select: 'id,payload,deleted,updated_at',
      user_id: `eq.${session.userId}`,
      order: 'updated_at.asc,id.asc',
      limit: String(PAGE_SIZE),
    });
    if (cursor)
      query.set(
        'or',
        `(updated_at.gt.${cursor.updatedAt},and(updated_at.eq.${cursor.updatedAt},id.gt.${cursor.id}))`,
      );
    return this.call(
      `/rest/v1/synced_${kind}?${query}`,
      { method: 'GET', token: session.accessToken },
      (json) => {
        const rows = RemoteRowsSchema.safeParse(json);
        return rows.success
          ? rows.data.map(({ id, payload, deleted, updated_at }) => ({
              id,
              payload,
              deleted,
              updatedAt: updated_at,
            }))
          : INVALID;
      },
    );
  }

  /** Right to erasure: deletes the account; the synced rows go with it (on delete cascade). */
  deleteAccount(session: Session): Promise<ApiResult<null>> {
    return this.call(
      '/rest/v1/rpc/delete_my_account',
      { method: 'POST', token: session.accessToken, body: {} },
      () => null,
    );
  }

  private toSession(json: unknown): Session | typeof INVALID {
    const parsed = TokenResponseSchema.safeParse(json);
    if (!parsed.success) return INVALID;
    const t = parsed.data;
    return {
      accessToken: t.access_token,
      refreshToken: t.refresh_token,
      expiresAt: t.expires_at ?? Math.floor(this.now() / 1000 + t.expires_in),
      userId: t.user.id,
      email: t.user.email,
    };
  }

  private async call<T>(
    path: string,
    init: { method: 'GET' | 'POST'; body?: unknown; token?: string; prefer?: string },
    read: (json: unknown) => T | typeof INVALID,
  ): Promise<ApiResult<T>> {
    const headers: Record<string, string> = { apikey: this.deps.publishableKey };
    if (init.body !== undefined) headers['content-type'] = 'application/json';
    if (init.token) headers.authorization = `Bearer ${init.token}`;
    if (init.prefer) headers.prefer = init.prefer;
    try {
      const response = await this.fetchImpl(`${this.deps.url}${path}`, {
        method: init.method,
        headers,
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
        credentials: 'omit',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) return { ok: false, reason: 'http', httpStatus: response.status };
      const text = await response.text();
      const value = read(text ? (JSON.parse(text) as unknown) : null);
      return value === INVALID ? { ok: false, reason: 'invalid' } : { ok: true, value };
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError')
        return { ok: false, reason: 'timeout' };
      if (error instanceof SyntaxError) return { ok: false, reason: 'invalid' };
      return { ok: false, reason: 'network' };
    }
  }
}
