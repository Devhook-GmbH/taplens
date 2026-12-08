import { z } from 'zod';
import { nonEmpty, secureUrl } from './primitives';

/**
 * Landing page (apps/web) build-time configuration. All keys are PUBLIC_ (exposed to the static
 * bundle by design) — never put secrets here. Source: GitHub `vars.*` in CI, untracked .env locally.
 */
export const WebEnvSchema = z.object({
  PUBLIC_SITE_URL: secureUrl,
  PUBLIC_CHROME_WEB_STORE_URL: secureUrl,
  PUBLIC_COMPANY_LEGAL_NAME: nonEmpty,
  PUBLIC_COMPANY_VAT_ID: z.string().regex(/^IT\d{11}$/, 'must be an Italian VAT id: IT + 11 digits'),
  PUBLIC_COMPANY_ADDRESS: nonEmpty,
  PUBLIC_COMPANY_REA: nonEmpty.optional(),
  PUBLIC_COMPANY_SHARE_CAPITAL: nonEmpty.optional(),
  PUBLIC_COMPANY_URL: secureUrl,
  PUBLIC_CONTACT_EMAIL: z.email(),
  PUBLIC_PRIVACY_EMAIL: z.email(),
});
export type WebEnv = z.infer<typeof WebEnvSchema>;
