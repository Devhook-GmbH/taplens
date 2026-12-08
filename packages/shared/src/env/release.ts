import { z } from 'zod';
import { nonEmpty, secureUrl } from './primitives';

/** Release automation (scripts/release/*) — runs only inside GitHub Actions. */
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
