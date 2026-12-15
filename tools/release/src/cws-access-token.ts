import type { ChromeWebStoreAuthEnv } from '@taplens/shared/env';
import { z } from 'zod';

/**
 * OAuth2 refresh-token grant for the Chrome Web Store API.
 *
 * The publisher account is an individual one (no Group Publisher), so the store cannot authorize a
 * service account: we exchange the owner's refresh token for a short-lived (≈1 h) access token at
 * publish time and hand it to `wxt-publish-extension` (API v2) as a bearer token.
 *
 * SECURITY: errors carry only the HTTP status and Google's OAuth error code (e.g. `invalid_grant`),
 * never request or response bodies — both contain credentials.
 */

export const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
export const CWS_SCOPE = 'https://www.googleapis.com/auth/chromewebstore';

const TokenResponseSchema = z.object({
  access_token: z.string().regex(/^\S+$/),
  token_type: z.string().regex(/^bearer$/i),
  expires_in: z.number().int().positive().optional(),
  scope: z.string().optional(),
});

const OAuthErrorSchema = z.object({ error: z.string().regex(/^[a-z_]{1,64}$/) });

export class CwsTokenError extends Error {
  constructor(message: string) {
    super(`Chrome Web Store token exchange failed: ${message} — see docs/setup-secrets.md §4`);
    this.name = 'CwsTokenError';
  }
}

const HINTS: Record<string, string> = {
  invalid_grant:
    'refresh token expired or revoked (an OAuth app left in "Testing" issues tokens valid 7 days) — regenerate CWS_REFRESH_TOKEN',
  invalid_client: 'CWS_CLIENT_ID / CWS_CLIENT_SECRET do not match an OAuth client',
  unauthorized_client: 'the refresh token was issued to a different OAuth client than CWS_CLIENT_ID',
};

export type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/** Exchanges the refresh token for an access token scoped to the Chrome Web Store. */
export const fetchCwsAccessToken = async (
  env: ChromeWebStoreAuthEnv,
  fetchImpl: Fetch = fetch,
  timeoutMs = 15_000,
): Promise<string> => {
  let res: Response;
  try {
    res = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: env.CWS_CLIENT_ID,
        client_secret: env.CWS_CLIENT_SECRET,
        refresh_token: env.CWS_REFRESH_TOKEN,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new CwsTokenError(`network error (${error instanceof Error ? error.name : 'unknown'})`);
  }

  const body: unknown = await res.json().catch(() => undefined);
  if (!res.ok) {
    const code = OAuthErrorSchema.safeParse(body).data?.error;
    const hint = code ? (HINTS[code] ?? code) : 'no OAuth error code';
    throw new CwsTokenError(`HTTP ${res.status} (${hint})`);
  }

  const token = TokenResponseSchema.safeParse(body);
  if (!token.success) throw new CwsTokenError('unexpected token response shape');
  const scopes = token.data.scope?.split(/\s+/);
  if (scopes && !scopes.includes(CWS_SCOPE)) {
    throw new CwsTokenError(`refresh token lacks the ${CWS_SCOPE} scope — regenerate CWS_REFRESH_TOKEN`);
  }
  return token.data.access_token;
};

/** OAuth client inputs that must never reach the child process (wxt only needs the access token). */
export const CWS_CREDENTIAL_KEYS = ['CWS_CLIENT_ID', 'CWS_CLIENT_SECRET', 'CWS_REFRESH_TOKEN'] as const;

/**
 * Environment for `wxt-publish-extension`: the parent's, minus the OAuth client credentials, plus the access
 * token as wxt's bearer-token input (named after service accounts; API v2 accepts any OAuth2 access
 * token with the chromewebstore scope).
 */
export const submitEnv = (parent: NodeJS.ProcessEnv, accessToken: string): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = { ...parent, CHROME_SERVICE_ACCOUNT_ACCESS_TOKEN: accessToken };
  for (const key of CWS_CREDENTIAL_KEYS) delete env[key];
  return env;
};
