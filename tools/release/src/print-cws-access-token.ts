/**
 * Prints a short-lived Chrome Web Store access token on stdout — and nothing else — for the release
 * workflow, which masks it and passes it to `wxt submit` through the environment only.
 * Inputs (CWS_CLIENT_ID, CWS_CLIENT_SECRET, CWS_REFRESH_TOKEN) come from env, validated by Zod.
 */
import { ChromeWebStoreAuthEnvSchema, parseEnv } from '@taplens/shared/env';
import { fetchCwsAccessToken } from './cws-access-token';

try {
  const env = parseEnv(ChromeWebStoreAuthEnvSchema, process.env, 'chrome-web-store');
  process.stdout.write(await fetchCwsAccessToken(env));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Chrome Web Store token exchange failed');
  process.exit(1);
}
