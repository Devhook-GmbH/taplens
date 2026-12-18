import * as z from 'zod/mini';

/**
 * Minimal Supabase Auth (GoTrue REST) client for the admin dashboard: password sign-in, token refresh,
 * sign-out. Deliberately not @supabase/supabase-js: three endpoints don't justify a large runtime
 * dependency on the public site.
 *
 * The session lives in sessionStorage (tab-scoped, gone when the tab closes; no cookies). It is
 * validated on read: a corrupted or legacy value is discarded, never trusted.
 *
 * `role` is the account's `app_metadata.role` as Supabase Auth returned it. The UI uses it only to
 * DENY early (no admin role ⇒ never render the dashboard); it never grants anything: the admin-api
 * Edge Function and the database RLS decide (ADR-0007).
 */

export const SESSION_STORAGE_KEY = 'taplens.admin.session.v1';
/** Refresh this long before expiry so a request never leaves with an expiring token. */
const REFRESH_MARGIN_MS = 60_000;

const SessionSchema = z.strictObject({
  accessToken: z.string().check(z.minLength(1)),
  refreshToken: z.string().check(z.minLength(1)),
  /** Epoch milliseconds. */
  expiresAt: z.number().check(z.int(), z.positive()),
  email: z.nullable(z.string()),
  role: z.nullable(z.string()),
});
export type AdminSession = z.infer<typeof SessionSchema>;

const TokenResponseSchema = z.object({
  access_token: z.string().check(z.minLength(1)),
  refresh_token: z.string().check(z.minLength(1)),
  expires_in: z.number().check(z.positive()),
  user: z.optional(
    z.object({
      email: z.nullish(z.string()),
      app_metadata: z.optional(z.object({ role: z.optional(z.unknown()) })),
    }),
  ),
});

export type SignInResult =
  | { readonly ok: true; readonly session: AdminSession }
  | {
      readonly ok: false;
      readonly reason: 'invalid-credentials' | 'network' | 'timeout' | 'http' | 'invalid-response';
    };

export interface AuthClientDeps {
  readonly supabaseUrl: string;
  readonly publishableKey: string;
  readonly storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  readonly fetch?: typeof fetch;
  readonly now?: () => number;
  readonly timeoutMs?: number;
}

export class AuthClient {
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly timeoutMs: number;
  private refreshing: Promise<AdminSession | null> | null = null;
  /** Source of truth for this page view; storage only survives reloads. */
  private memory: AdminSession | null = null;

  constructor(private readonly deps: AuthClientDeps) {
    this.fetchImpl = deps.fetch ?? globalThis.fetch.bind(globalThis);
    this.now = deps.now ?? Date.now;
    this.timeoutMs = deps.timeoutMs ?? 10_000;
  }

  /** The stored session, if any and well-formed (expiry is handled by `accessToken()`). */
  session(): AdminSession | null {
    if (this.memory) return this.memory;
    try {
      const raw = this.deps.storage?.getItem(SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = SessionSchema.safeParse(JSON.parse(raw));
      if (parsed.success) {
        this.memory = parsed.data;
        return parsed.data;
      }
    } catch {
      // unreadable storage or invalid JSON: fall through and discard
    }
    this.clear();
    return null;
  }

  async signIn(email: string, password: string): Promise<SignInResult> {
    const result = await this.token('password', { email, password });
    if (result.ok) this.store(result.session);
    return result;
  }

  /** A valid access token, refreshed when close to expiry; null ⇒ the user must sign in again. */
  async accessToken(): Promise<string | null> {
    const current = this.session();
    if (!current) return null;
    if (current.expiresAt - this.now() > REFRESH_MARGIN_MS) return current.accessToken;
    // Concurrent callers share one refresh (refresh tokens are single-use).
    this.refreshing ??= this.refresh(current).finally(() => {
      this.refreshing = null;
    });
    return (await this.refreshing)?.accessToken ?? null;
  }

  /** Revokes the session server-side (best effort) and always clears it locally. */
  async signOut(): Promise<void> {
    const current = this.session();
    this.clear();
    if (!current) return;
    try {
      await this.fetchImpl(`${this.deps.supabaseUrl}/auth/v1/logout`, {
        method: 'POST',
        headers: { apikey: this.deps.publishableKey, authorization: `Bearer ${current.accessToken}` },
        credentials: 'omit',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      // offline sign-out still ends the local session; the access token expires on its own
    }
  }

  private async refresh(current: AdminSession): Promise<AdminSession | null> {
    const result = await this.token('refresh_token', { refresh_token: current.refreshToken });
    if (!result.ok) {
      this.clear();
      return null;
    }
    const session = { ...result.session, email: result.session.email ?? current.email };
    this.store(session);
    return session;
  }

  private async token(
    grant: 'password' | 'refresh_token',
    body: Record<string, string>,
  ): Promise<SignInResult> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.deps.supabaseUrl}/auth/v1/token?grant_type=${grant}`, {
        method: 'POST',
        headers: { apikey: this.deps.publishableKey, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        credentials: 'omit',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
      return { ok: false, reason: timedOut ? 'timeout' : 'network' };
    }
    // GoTrue answers 400/401 for wrong credentials and for revoked/used refresh tokens.
    if (response.status === 400 || response.status === 401)
      return { ok: false, reason: 'invalid-credentials' };
    if (!response.ok) return { ok: false, reason: 'http' };
    const parsed = TokenResponseSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) return { ok: false, reason: 'invalid-response' };
    return {
      ok: true,
      session: {
        accessToken: parsed.data.access_token,
        refreshToken: parsed.data.refresh_token,
        expiresAt: this.now() + Math.round(parsed.data.expires_in * 1_000),
        email: parsed.data.user?.email ?? null,
        role:
          typeof parsed.data.user?.app_metadata?.role === 'string'
            ? parsed.data.user.app_metadata.role
            : null,
      },
    };
  }

  private store(session: AdminSession): void {
    this.memory = session;
    try {
      this.deps.storage?.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } catch {
      // storage full/blocked: the session still works for this page view
    }
  }

  private clear(): void {
    this.memory = null;
    try {
      this.deps.storage?.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // nothing else to do
    }
  }
}
