import { z } from 'zod';
import { publishableKey, secureUrl } from './primitives';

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
});
export type ExtensionEnv = z.infer<typeof ExtensionEnvSchema>;
