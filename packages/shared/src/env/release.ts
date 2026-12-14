import * as z from 'zod/mini';
import { nonEmpty, secureUrl } from './primitives.ts';

/** Release automation (tools/release) — runs only inside GitHub Actions. */
export const ReleaseEmailEnvSchema = z.object({
  RESEND_API_KEY: nonEmpty.check(z.startsWith('re_')),
  RESEND_SEGMENT_ID: nonEmpty,
  RESEND_FROM: nonEmpty,
  SITE_URL: secureUrl,
  RELEASE_TAG: z.string().check(z.regex(/^[\w.-]+-v\d+\.\d+\.\d+(-[\w.]+)?$|^v\d+\.\d+\.\d+(-[\w.]+)?$/)),
  RELEASE_NOTES: z._default(z.string().check(z.maxLength(50_000)), ''),
  DRY_RUN: z._default(z.enum(['true', 'false']), 'false'),
});
export type ReleaseEmailEnv = z.infer<typeof ReleaseEmailEnvSchema>;

/**
 * Chrome Web Store publishing (release workflow): OAuth2 client + refresh token of the extension
 * owner, exchanged at publish time for a short-lived access token (see tools/release).
 */
export const ChromeWebStoreAuthEnvSchema = z.object({
  CWS_CLIENT_ID: nonEmpty.check(
    z.regex(/^[\w-]+\.apps\.googleusercontent\.com$/, {
      message: 'must be a Google OAuth client ID (…apps.googleusercontent.com)',
    }),
  ),
  CWS_CLIENT_SECRET: nonEmpty,
  CWS_REFRESH_TOKEN: nonEmpty,
});
export type ChromeWebStoreAuthEnv = z.infer<typeof ChromeWebStoreAuthEnvSchema>;
