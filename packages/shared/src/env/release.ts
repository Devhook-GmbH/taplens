import { z } from 'zod';
import { nonEmpty, secureUrl } from './primitives.ts';

/** Release automation (tools/release) — runs only inside GitHub Actions. */
export const ReleaseEmailEnvSchema = z.object({
  RESEND_API_KEY: nonEmpty.startsWith('re_'),
  RESEND_SEGMENT_ID: nonEmpty,
  RESEND_FROM: nonEmpty,
  SITE_URL: secureUrl,
  RELEASE_TAG: z.string().regex(/^[\w.-]+-v\d+\.\d+\.\d+(-[\w.]+)?$|^v\d+\.\d+\.\d+(-[\w.]+)?$/),
  RELEASE_NOTES: z.string().max(50_000).default(''),
  DRY_RUN: z.enum(['true', 'false']).default('false'),
});
export type ReleaseEmailEnv = z.infer<typeof ReleaseEmailEnvSchema>;

/**
 * Chrome Web Store publishing (release workflow): OAuth2 client + refresh token of the extension
 * owner, exchanged at publish time for a short-lived access token (see tools/release).
 */
export const ChromeWebStoreAuthEnvSchema = z.object({
  CWS_CLIENT_ID: nonEmpty.regex(/^[\w-]+\.apps\.googleusercontent\.com$/, {
    message: 'must be a Google OAuth client ID (…apps.googleusercontent.com)',
  }),
  CWS_CLIENT_SECRET: nonEmpty,
  CWS_REFRESH_TOKEN: nonEmpty,
});
export type ChromeWebStoreAuthEnv = z.infer<typeof ChromeWebStoreAuthEnvSchema>;
