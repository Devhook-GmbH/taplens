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
