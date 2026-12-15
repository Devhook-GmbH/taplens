import * as z from 'zod/mini';
import { LOCALES, type Locale } from '../i18n/locales.ts';

/**
 * Confirmation token: AES-256-GCM over `{ email, locale, exp }`, key derived with HKDF from a server
 * secret. Encrypted, not only signed: the address never appears in a URL, a log or a browser history,
 * and nothing about the request is stored until the owner confirms. WebCrypto only (Node and Deno).
 */

const VERSION = 'v1';
const encoder = new TextEncoder();

const PayloadSchema = z.strictObject({
  email: z.email(),
  locale: z.enum(LOCALES),
  /** Expiry, epoch milliseconds. */
  exp: z.number().check(z.int(), z.positive()),
});
export type TokenPayload = z.infer<typeof PayloadSchema>;

export type OpenedToken =
  | { readonly ok: true; readonly email: string; readonly locale: Locale }
  | { readonly ok: false; readonly reason: 'invalid' | 'expired' };

const toBase64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const fromBase64Url = (text: string): Uint8Array<ArrayBuffer> | null => {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
};

/** HKDF with a purpose label: the same server secret can never produce this key for anything else. */
const deriveKey = async (secret: string): Promise<CryptoKey> => {
  if (secret.length < 32) throw new Error('updates token secret is too short');
  const base = await crypto.subtle.importKey('raw', encoder.encode(secret), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: encoder.encode('taplens/updates'),
      info: encoder.encode('confirmation-token/v1'),
    },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
};

export const sealToken = async (secret: string, payload: TokenPayload): Promise<string> => {
  const key = await deriveKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(JSON.stringify(PayloadSchema.parse(payload))),
  );
  return `${VERSION}.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(sealed))}`;
};

/** Never throws: a tampered, foreign or malformed token is `invalid`, a late one `expired`. */
export const openToken = async (secret: string, token: string, nowMs: number): Promise<OpenedToken> => {
  const [version, ivText, sealedText, ...rest] = token.split('.');
  const iv = fromBase64Url(ivText ?? '');
  const sealed = fromBase64Url(sealedText ?? '');
  if (version !== VERSION || rest.length > 0 || !iv || iv.length !== 12 || !sealed) {
    return { ok: false, reason: 'invalid' };
  }
  let payload: unknown;
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await deriveKey(secret), sealed);
    payload = JSON.parse(new TextDecoder().decode(plain));
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  const parsed = PayloadSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, reason: 'invalid' };
  if (parsed.data.exp <= nowMs) return { ok: false, reason: 'expired' };
  return { ok: true, email: parsed.data.email, locale: parsed.data.locale };
};
