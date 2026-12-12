/**
 * Uploads and submits the extension zip to the Chrome Web Store (API v2) — release workflow only.
 *
 *   pnpm --filter @taplens/release-tools run submit-chrome -- <absolute path to taplens-*-chrome.zip>
 *
 * Exchanges CWS_CLIENT_ID/CWS_CLIENT_SECRET/CWS_REFRESH_TOKEN (Zod-validated) for a short-lived
 * access token and hands it to `wxt submit` through the child's environment only: the token is never
 * printed, so the workflow needs no `::add-mask::` (which `::stop-commands::` could defeat).
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ChromeWebStoreAuthEnvSchema, parseEnv } from '@taplens/shared/env';
import { fetchCwsAccessToken, submitEnv } from './cws-access-token';

const args = process.argv.slice(2).filter((a) => a !== '--');
const zip = args[0];
if (!zip || !path.isAbsolute(zip) || !/taplens-[\w.-]+-chrome\.zip$/.test(zip) || !existsSync(zip)) {
  console.error('submit-chrome: pass the absolute path of an existing taplens-<version>-chrome.zip');
  process.exit(2);
}

try {
  const auth = parseEnv(ChromeWebStoreAuthEnvSchema, process.env, 'chrome-web-store');
  const token = await fetchCwsAccessToken(auth);
  const extensionDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../apps/extension');
  const result = spawnSync('pnpm', ['exec', 'wxt', 'submit', '--chrome-zip', zip], {
    cwd: extensionDir,
    env: submitEnv(process.env, token),
    stdio: 'inherit',
  });
  process.exit(result.status ?? 1);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Chrome Web Store submission failed');
  process.exit(1);
}
