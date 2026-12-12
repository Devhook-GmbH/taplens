import { ChromeWebStoreAuthEnvSchema, parseEnv } from '@taplens/shared/env';
import { describe, expect, it, vi } from 'vitest';
import {
  CWS_CREDENTIAL_KEYS,
  CWS_SCOPE,
  CwsTokenError,
  type Fetch,
  fetchCwsAccessToken,
  GOOGLE_TOKEN_ENDPOINT,
  submitEnv,
} from './cws-access-token';

const env = {
  CWS_CLIENT_ID: '1234-abc.apps.googleusercontent.com',
  CWS_CLIENT_SECRET: 'client-secret-never-printed',
  CWS_REFRESH_TOKEN: '1//refresh-token-never-printed',
};

const respond = (status: number, body: unknown): Fetch =>
  vi.fn<Fetch>(async () =>
    typeof body === 'string'
      ? new Response(body, { status })
      : new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  );

const failure = async (fetchImpl: Fetch): Promise<string> => {
  const error = await fetchCwsAccessToken(env, fetchImpl).then(
    () => expect.unreachable(),
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(CwsTokenError);
  const message = (error as Error).message;
  expect(message).not.toContain('never-printed');
  return message;
};

describe('fetchCwsAccessToken', () => {
  it('posts a form-encoded refresh-token grant and returns the access token', async () => {
    const fetchImpl = respond(200, {
      access_token: 'fake-access-token',
      token_type: 'Bearer',
      expires_in: 3599,
      scope: CWS_SCOPE,
    });
    await expect(fetchCwsAccessToken(env, fetchImpl)).resolves.toBe('fake-access-token');

    const [url, init] = vi.mocked(fetchImpl).mock.calls[0] ?? [];
    expect(url).toBe(GOOGLE_TOKEN_ENDPOINT);
    expect(init?.method).toBe('POST');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    const form = new URLSearchParams(String(init?.body));
    expect(Object.fromEntries(form)).toEqual({
      grant_type: 'refresh_token',
      client_id: env.CWS_CLIENT_ID,
      client_secret: env.CWS_CLIENT_SECRET,
      refresh_token: env.CWS_REFRESH_TOKEN,
    });
  });

  it('accepts a response without an explicit scope', async () => {
    await expect(
      fetchCwsAccessToken(env, respond(200, { access_token: 'fake-token', token_type: 'bearer' })),
    ).resolves.toBe('fake-token');
  });

  it('explains an expired or revoked refresh token', async () => {
    const message = await failure(respond(400, { error: 'invalid_grant', error_description: 'Bad Request' }));
    expect(message).toContain('HTTP 400');
    expect(message).toContain('CWS_REFRESH_TOKEN');
  });

  it('explains a wrong client', async () => {
    expect(await failure(respond(401, { error: 'invalid_client' }))).toContain('CWS_CLIENT_SECRET');
  });

  it('passes through unknown OAuth error codes but never free-form bodies', async () => {
    expect(await failure(respond(400, { error: 'invalid_request' }))).toContain('invalid_request');
    expect(await failure(respond(502, '<html>client-secret-never-printed</html>'))).toContain(
      'HTTP 502 (no OAuth error code)',
    );
  });

  it('rejects a token without the Chrome Web Store scope', async () => {
    const message = await failure(
      respond(200, { access_token: 'fake-token', token_type: 'Bearer', scope: 'openid email' }),
    );
    expect(message).toContain('scope');
  });

  it('rejects unexpected success payloads', async () => {
    expect(await failure(respond(200, { access_token: 'two words', token_type: 'Bearer' }))).toContain(
      'unexpected token response shape',
    );
    expect(await failure(respond(200, 'not json'))).toContain('unexpected token response shape');
  });

  it('reports network errors by error name only', async () => {
    const fetchImpl = vi.fn<Fetch>(async () => {
      throw new DOMException('client-secret-never-printed', 'TimeoutError');
    });
    expect(await failure(fetchImpl)).toContain('network error (TimeoutError)');
  });
});

describe('ChromeWebStoreAuthEnvSchema', () => {
  it('accepts a complete configuration', () => {
    expect(parseEnv(ChromeWebStoreAuthEnvSchema, env, 'cws')).toEqual(env);
  });

  it('rejects a malformed client ID and missing keys, naming keys only', () => {
    expect(() =>
      parseEnv(ChromeWebStoreAuthEnvSchema, { ...env, CWS_CLIENT_ID: 'client-secret-never-printed' }, 'cws'),
    ).toThrow(/CWS_CLIENT_ID: must be a Google OAuth client ID/);
    expect(() => parseEnv(ChromeWebStoreAuthEnvSchema, { CWS_CLIENT_ID: env.CWS_CLIENT_ID }, 'cws')).toThrow(
      /CWS_CLIENT_SECRET: missing[\s\S]*CWS_REFRESH_TOKEN: missing/,
    );
    try {
      parseEnv(ChromeWebStoreAuthEnvSchema, { ...env, CWS_CLIENT_ID: 'client-secret-never-printed' }, 'cws');
    } catch (error) {
      expect((error as Error).message).not.toContain('never-printed');
    }
  });

  it('rejects blank values', () => {
    expect(() => parseEnv(ChromeWebStoreAuthEnvSchema, { ...env, CWS_REFRESH_TOKEN: '   ' }, 'cws')).toThrow(
      /CWS_REFRESH_TOKEN/,
    );
  });
});

describe('submitEnv', () => {
  it('passes the access token and strips the OAuth client credentials', () => {
    const parent = { ...env, PATH: '/usr/bin', CHROME_EXTENSION_ID: 'abc' };
    const child = submitEnv(parent, 'fake-access-token');
    expect(child.CHROME_SERVICE_ACCOUNT_ACCESS_TOKEN).toBe('fake-access-token');
    expect(child.PATH).toBe('/usr/bin');
    expect(child.CHROME_EXTENSION_ID).toBe('abc');
    for (const key of CWS_CREDENTIAL_KEYS) expect(child[key], key).toBeUndefined();
    expect(parent.CWS_REFRESH_TOKEN).toBe(env.CWS_REFRESH_TOKEN); // parent untouched
  });
});
