import * as z from 'zod/mini';

const isLocalHost = (url: URL): boolean => ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);

/**
 * True for a validated URL on this machine (localhost, 127.0.0.1, [::1]): a local dev server, which a
 * build may point at but must never depend on being up. False for anything else, malformed included.
 */
export const isLoopbackUrl = (value: string): boolean => URL.canParse(value) && isLocalHost(new URL(value));

/** Absolute URL; HTTPS is mandatory except for localhost (local dev / E2E). No trailing slash. */
export const secureUrl = z.pipe(
  z
    .pipe(
      z.url(),
      z.transform((value: string) => new URL(value)),
    )
    .check(
      z.refine((url: URL) => url.protocol === 'https:' || (url.protocol === 'http:' && isLocalHost(url)), {
        message: 'must use https:// (http allowed only for localhost)',
      }),
    ),
  z.transform((url: URL) => url.toString().replace(/\/$/, '')),
);

export const nonEmpty = z.string().check(z.trim(), z.minLength(1));

/**
 * Optional `secureUrl`. CI maps an unset GitHub Variable to "" (`${{ vars.X }}`), so an empty string
 * means "not configured", exactly like a missing key.
 */
export const optionalUrl = z.union([
  z.optional(secureUrl),
  z.pipe(
    z.literal(''),
    z.transform(() => undefined),
  ),
]);

/**
 * Optional text. CI maps an unset GitHub Variable to "" (`${{ vars.X }}`), so an empty string means
 * "not configured", exactly like a missing key.
 */
export const optionalText = z.union([
  z.optional(nonEmpty),
  z.pipe(
    z.literal(''),
    z.transform(() => undefined),
  ),
]);

/** Italian VAT id (partita IVA): 11 digits, with or without the `IT` prefix; normalised to `IT…`. */
export const italianVatId = z.pipe(
  z
    .string()
    .check(
      z.trim(),
      z.regex(/^(?:IT)?\d{11}$/, 'must be an Italian VAT id: 11 digits, optionally prefixed by IT'),
    ),
  z.transform((v: string) => (v.startsWith('IT') ? v : `IT${v}`)),
);

/** "true"/"false" strings from CI variables → boolean. */
export const booleanFlag = z.union([
  z.pipe(
    z.enum(['true', 'false']),
    z.transform((v: 'true' | 'false') => v === 'true'),
  ),
  z.boolean(),
]);

/**
 * Optional on/off release switch: a missing key, "" (unset GitHub Variable) and "false" are OFF;
 * only "true" (or `true`) is ON.
 */
export const optionalFlag = z.pipe(
  z.optional(
    z.union([
      booleanFlag,
      z.pipe(
        z.literal(''),
        z.transform(() => false),
      ),
    ]),
  ),
  z.transform((v: boolean | undefined) => v === true),
);

/**
 * Supabase key that may ship in a public bundle. Rejects secret/service-role keys so a mis-set
 * variable fails the build instead of leaking full database access (message never echoes the value).
 */
export const publishableKey = nonEmpty.check(
  z.refine((key: string) => !key.startsWith('sb_secret_') && !/^eyJ[\w-]+\.eyJ[\w-]*/.test(key), {
    message: 'must be a publishable key (sb_publishable_…), never a secret or service-role key',
  }),
);
