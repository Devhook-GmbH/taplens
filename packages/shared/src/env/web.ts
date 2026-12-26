import * as z from 'zod/mini';
import {
  italianVatId,
  nonEmpty,
  optionalFlag,
  optionalText,
  optionalUrl,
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
  /** Firefox Add-ons (AMO) listing: the store CTAs send Firefox visitors here (apps/web/src/lib/campaign.ts). */
  PUBLIC_FIREFOX_ADD_ONS_URL: secureUrl,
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
  PUBLIC_ACCOUNT_SYNC: optionalFlag,
  /**
   * Public source repository (Apache-2.0). Optional: unset or "" hides every "open source" mention
   * and link on the landing, so the copy can ship before the repository is public and turns on with
   * the variable alone.
   */
  PUBLIC_SOURCE_REPO_URL: optionalUrl,
});
export type WebEnv = z.infer<typeof WebEnvSchema>;
