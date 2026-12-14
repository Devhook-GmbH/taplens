import { z } from 'zod';
import {
  booleanFlag,
  italianVatId,
  nonEmpty,
  optionalText,
  publishableKey,
  secureUrl,
} from './primitives.ts';

/**
 * Landing page (apps/web) build-time configuration. All keys are PUBLIC_ (exposed to the static
 * bundle by design) — never put secrets here. Source: GitHub `vars.*` in CI, untracked .env locally.
 */
export const WebEnvSchema = z.object({
  PUBLIC_SITE_URL: secureUrl,
  PUBLIC_CHROME_WEB_STORE_URL: secureUrl,
  PUBLIC_COMPANY_LEGAL_NAME: nonEmpty,
  PUBLIC_COMPANY_VAT_ID: italianVatId,
  PUBLIC_COMPANY_ADDRESS: nonEmpty,
  PUBLIC_COMPANY_REA: optionalText,
  PUBLIC_COMPANY_SHARE_CAPITAL: optionalText,
  PUBLIC_COMPANY_URL: secureUrl,
  PUBLIC_CONTACT_EMAIL: z.email(),
  PUBLIC_PRIVACY_EMAIL: z.email(),
  /**
   * Admin dashboard (/admin) only: Supabase Auth sign-in + the admin-api Edge Function. Public by
   * design (publishable key, protected by RLS). CI fills them from the same GitHub Variables as the
   * extension (WXT_SUPABASE_URL / WXT_SUPABASE_PUBLISHABLE_KEY): one source of truth.
   */
  PUBLIC_SUPABASE_URL: secureUrl,
  PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
  /**
   * Optional free account + cloud sync (ADR-0017): publishes the privacy policy's account section.
   * OFF unless "true". Same GitHub Variable as the extension flag (ENABLE_ACCOUNT_SYNC), so policy
   * and feature are switched on together; unset in CI arrives as "".
   */
  PUBLIC_ACCOUNT_SYNC: booleanFlag
    .or(z.literal('').transform(() => false))
    .optional()
    .transform((v) => v === true),
});
export type WebEnv = z.infer<typeof WebEnvSchema>;
