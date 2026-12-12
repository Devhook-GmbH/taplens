import { z } from 'zod';

const isLocalHost = (url: URL): boolean => ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);

/** Absolute URL; HTTPS is mandatory except for localhost (local dev / E2E). No trailing slash. */
export const secureUrl = z
  .url()
  .transform((value) => new URL(value))
  .refine((url) => url.protocol === 'https:' || (url.protocol === 'http:' && isLocalHost(url)), {
    message: 'must use https:// (http allowed only for localhost)',
  })
  .transform((url) => url.toString().replace(/\/$/, ''));

export const nonEmpty = z.string().trim().min(1);

/**
 * Optional text. CI maps an unset GitHub Variable to "" (`${{ vars.X }}`), so an empty string means
 * "not configured", exactly like a missing key.
 */
export const optionalText = nonEmpty.optional().or(z.literal('').transform(() => undefined));

/** Italian VAT id (partita IVA): 11 digits, with or without the `IT` prefix; normalised to `IT…`. */
export const italianVatId = z
  .string()
  .trim()
  .regex(/^(?:IT)?\d{11}$/, 'must be an Italian VAT id: 11 digits, optionally prefixed by IT')
  .transform((v) => (v.startsWith('IT') ? v : `IT${v}`));

/** "true"/"false" strings from CI variables → boolean. */
export const booleanFlag = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true')
  .or(z.boolean());

/**
 * Supabase key that may ship in a public bundle. Rejects secret/service-role keys so a mis-set
 * variable fails the build instead of leaking full database access (message never echoes the value).
 */
export const publishableKey = nonEmpty.refine(
  (key) => !key.startsWith('sb_secret_') && !/^eyJ[\w-]+\.eyJ[\w-]*/.test(key),
  { message: 'must be a publishable key (sb_publishable_…), never a secret or service-role key' },
);
