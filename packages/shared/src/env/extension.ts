import * as z from 'zod/mini';
import { nonEmpty, optionalFlag, publishableKey, secureUrl } from './primitives.ts';

/**
 * Browser extension (apps/extension) build-time configuration. These values are compiled into
 * the public .zip, so they MUST be public-by-design (Supabase publishable key is protected by RLS).
 */
export const ExtensionEnvSchema = z.object({
  WXT_SITE_URL: secureUrl,
  WXT_API_BASE_URL: secureUrl,
  WXT_SUPABASE_URL: secureUrl,
  WXT_SUPABASE_PUBLISHABLE_KEY: publishableKey,
  WXT_BUG_REPORT_URL: secureUrl,
  /** Publisher credit in the dashboard footer (same values as the landing's company variables). */
  WXT_COMPANY_NAME: nonEmpty,
  WXT_COMPANY_URL: secureUrl,
  /**
   * Firefox add-on id from the AMO listing (`name@domain` or `{uuid}`). Optional: only signed
   * Firefox releases need it; Chromium builds and CI verification builds work without it.
   */
  WXT_FIREFOX_ADDON_ID: z.union([
    z.optional(
      z
        .string()
        .check(
          z.trim(),
          z.regex(
            /^(?:[\w.+-]+@[\w.-]+|\{[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\})$/i,
            { message: 'must be an add-on id like name@domain or {uuid}' },
          ),
        ),
    ),
    z.pipe(
      z.literal(''),
      z.transform(() => undefined),
    ),
  ]),
  /**
   * Optional free account + cloud sync (Step 6, ADR-0017). OFF unless "true": it ships only once
   * custom SMTP is live and the privacy policy's account section is published (GitHub Variable
   * ENABLE_ACCOUNT_SYNC; unset in CI arrives as "").
   */
  WXT_ACCOUNT_SYNC: optionalFlag,
});
export type ExtensionEnv = z.infer<typeof ExtensionEnvSchema>;

/**
 * Local build settings, read by wxt.config.ts only. No `WXT_` prefix on purpose: Vite compiles
 * `WXT_*` values into the bundle (`import.meta.env`), and the AMO source archive records every
 * `ExtensionEnvSchema` key; these values reach neither.
 */
export const ExtensionLocalBuildEnvSchema = z.object({
  /**
   * Public key (base64 DER SubjectPublicKeyInfo, as in a manifest `key`) that pins the extension id
   * of an UNPACKED Chromium build, wherever its folder is. Local only: never a GitHub Variable; a CI
   * build refuses it and a zip (store package) never carries it.
   */
  TAPLENS_DEV_MANIFEST_KEY: z.union([
    z.optional(
      z.string().check(
        z.trim(),
        z.regex(/^MII[A-Za-z0-9+/]{100,2000}={0,2}$/, {
          message: 'must be a base64 public key (openssl … -pubout -outform DER | base64 -w0)',
        }),
      ),
    ),
    z.pipe(
      z.literal(''),
      z.transform(() => undefined),
    ),
  ]),
});
export type ExtensionLocalBuildEnv = z.infer<typeof ExtensionLocalBuildEnvSchema>;
