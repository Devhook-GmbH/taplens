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
