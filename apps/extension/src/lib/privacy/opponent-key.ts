import { API_CONTRACT } from '@taplens/shared/endstep';

/** Bytes of the device key (HMAC-SHA-256) and of each fingerprint kept (128 bits, 22 base64url). */
const DEVICE_KEY_BYTES = 32;
const FINGERPRINT_BYTES = 16;
const MAX_USERNAME = 64;

export interface OpponentKeyDeps {
  /** The stored device key (base64), or anything else when there is none yet. */
  readonly load: () => Promise<unknown>;
  readonly save: (key: string) => Promise<void>;
  readonly crypto: Crypto;
}

/** The username as compared: Unicode-normalised, trimmed, lower case; null for no name or a bot. */
export const normalizeUsername = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null;
  const name = raw.normalize('NFKC').trim().toLowerCase();
  if (name.length === 0 || name.length > MAX_USERNAME || API_CONTRACT.botName.test(name)) return null;
  return name;
};

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> | null => {
  try {
    const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    return bytes.length === DEVICE_KEY_BYTES ? bytes : null;
  } catch {
    return null;
  }
};

/**
 * Keyed fingerprints of opponents' usernames (ADR-0063): HMAC-SHA-256 with a random key created on
 * this device and kept only by the background, cut to 128 bits. The same opponent always gets the
 * same fingerprint here, and one that means nothing anywhere else; the name itself is never kept.
 * Background only: the key never reaches a page, a content script, the sync or a backup.
 */
export const createOpponentKeys = (deps: OpponentKeyDeps) => {
  let deviceKey: Promise<CryptoKey> | null = null;
  const key = () => {
    deviceKey ??= (async () => {
      let bytes: Uint8Array<ArrayBuffer> | null = fromBase64(String(await deps.load()));
      if (!bytes) {
        bytes = deps.crypto.getRandomValues(new Uint8Array(DEVICE_KEY_BYTES));
        await deps.save(toBase64(bytes));
      }
      return deps.crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    })();
    deviceKey.catch(() => {
      deviceKey = null; // storage unreadable: try again next time
    });
    return deviceKey;
  };
  return {
    /** The opponent's fingerprint, or null for no usable name (empty, too long, a bot). */
    async keyFor(raw: unknown): Promise<string | null> {
      const name = normalizeUsername(raw);
      if (!name) return null;
      const signature = await deps.crypto.subtle.sign('HMAC', await key(), new TextEncoder().encode(name));
      return toBase64(new Uint8Array(signature).slice(0, FINGERPRINT_BYTES))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    },
  };
};

export type OpponentKeys = ReturnType<typeof createOpponentKeys>;
