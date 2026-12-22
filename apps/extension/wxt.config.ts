import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { ENDSTEP_MATCH_PATTERNS } from '@taplens/shared/endstep';
import {
  ExtensionEnvSchema,
  ExtensionLocalBuildEnvSchema,
  isLoopbackUrl,
  parseEnv,
} from '@taplens/shared/env';
import { DEFAULT_LOCALE, LOCALES } from '@taplens/shared/i18n';
import { assertCompleteTranslations } from '@taplens/shared/i18n/schema';
import { MetagameCatalogueSchema } from '@taplens/shared/metagame';
import { serializeCatalogue } from '@taplens/shared/metagame/build';
import { overlayLabels } from '@taplens/ui/i18n';
import { defineConfig } from 'wxt';
import { computeBuildId } from './build-id';
import { devManifestKey, withoutManifestKey } from './manifest-key';
import {
  auditSourceArchive,
  BUILD_ENV_FILE,
  SOURCE_EXCLUDE,
  SOURCE_INCLUDE,
  zipEntries,
} from './source-archive';
import { extensionMessages, storeMessagesJson } from './src/locales';
import { accountMessages } from './src/locales/account';

// Configuration comes from WXT's own loader, which fills process.env before any hook runs: the
// untracked .env, then the mode's files on top (.env.production[.local] for `wxt build`,
// .env.development[.local] for `wxt` dev); variables already set in the shell or CI (`vars.*`) win
// over every file. Never preload .env here: it would beat the mode's files, so a local production
// build could not leave the local dev site.

/**
 * Firefox ≥ 142: built-in data-consent API (`data_collection_permissions`). Desktop has it since 140,
 * Android since 142; without `gecko_android` the AMO linter checks Android against this value too, so
 * 140 warns (KEY_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION). 140/141 are out of support (ESR 140 ended
 * 2026-09-29; ESR 153 follows).
 */
const FIREFOX_MIN_VERSION = '142.0';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** Offline seed of the metagame catalogue (ADR-0019), shipped as data (meta/archetypes.json), not JS. */
const SEED_CATALOGUE = path.join(repoRoot, 'packages/shared/src/metagame/seed-catalogue.json');
const buildEnvPath = path.join(repoRoot, BUILD_ENV_FILE);
let cachedBuildId: string | undefined;
const buildId = () => {
  cachedBuildId ??= computeBuildId(repoRoot);
  return cachedBuildId;
};

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  // Explicit imports only: easier to read, grep and refactor than auto-imports.
  imports: false,
  // One MV3 code base for every target: Chromium (Chrome/Edge/Brave) and Firefox.
  manifestVersion: 3,
  // The build id (ADR-0037): pages and content scripts check that the background is the same build.
  vite: () => ({ plugins: [tailwindcss()], define: { __TAPLENS_BUILD_ID__: JSON.stringify(buildId()) } }),
  hooks: {
    // Fail fast before bundling (dev and build). `wxt prepare` (postinstall) needs no configuration.
    'build:before': (wxt) => {
      const env = parseEnv(ExtensionEnvSchema, process.env, 'extension');
      // Allowed (local verify, E2E), but never silent: such a build only links to a local dev site.
      if (wxt.config.mode === 'production' && isLoopbackUrl(env.WXT_SITE_URL))
        wxt.logger.warn(
          '[env] WXT_SITE_URL is a local dev site: links point there and the published catalogue is never checked. ' +
            'For a build to load in a browser against the live site, set the public values in .env.production.local (docs/setup-secrets.md §7).',
        );
      assertCompleteTranslations('extension', extensionMessages);
      assertCompleteTranslations('account', accountMessages);
      assertCompleteTranslations('overlay', overlayLabels);
    },
    // A Firefox zip is a store upload: without a stable add-on id AMO rejects MV3 (store doc, B4).
    'zip:start': (wxt) => {
      if (wxt.config.browser === 'firefox' && !process.env.WXT_FIREFOX_ADDON_ID?.trim())
        throw new Error(
          '[zip] WXT_FIREFOX_ADDON_ID is required for a Firefox package (docs/setup-secrets.md)',
        );
    },
    // A zip is a store package: the Web Store assigns the id, so a local dev key never goes in it.
    'zip:extension:start': (wxt) => {
      const file = path.join(wxt.config.outDir, 'manifest.json');
      const stripped = withoutManifestKey(readFileSync(file, 'utf8'));
      if (stripped === null) return;
      writeFileSync(file, stripped);
      wxt.logger.info('[zip] manifest key left out: store packages never carry the local dev key');
    },
    // AMO rebuilds from source: ship the public build values of THIS build next to the sources
    // (WXT_* are compiled into the bundle anyway, so they are public by design), then audit the
    // archive: every file a reviewer needs, nothing local or unrelated.
    'zip:sources:start': () => {
      // Single-quoted: `set -a; . amo-build.env` (BUILD-FROM-SOURCE.md) must survive spaces (company name).
      const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
      const env = Object.keys(ExtensionEnvSchema.shape).map(
        (key) => `${key}=${quote(process.env[key] ?? '')}`,
      );
      writeFileSync(
        buildEnvPath,
        `# Public build values of this release (compiled into the bundle). Load into the environment to rebuild.\n${env.join('\n')}\n`,
      );
    },
    'zip:sources:done': (_wxt, zipPath) => {
      rmSync(buildEnvPath, { force: true });
      const problems = auditSourceArchive(zipEntries(readFileSync(zipPath)));
      if (problems.length > 0) throw new Error(`[zip] source archive rejected:\n  ${problems.join('\n  ')}`);
    },
    // Store listing in 5 languages, generated from the type-checked dictionaries (single source).
    'build:publicAssets': (_wxt, files) => {
      for (const locale of LOCALES) {
        files.push({ relativeDest: `_locales/${locale}/messages.json`, contents: storeMessagesJson(locale) });
      }
      // Validated at build time: an invalid seed fails the build instead of the background at runtime.
      const seed = MetagameCatalogueSchema.parse(JSON.parse(readFileSync(SEED_CATALOGUE, 'utf8')));
      files.push({ relativeDest: 'meta/archetypes.json', contents: serializeCatalogue(seed) });
    },
  },
  manifest: ({ browser }) => {
    const env = parseEnv(ExtensionEnvSchema, process.env, 'extension');
    const local = parseEnv(ExtensionLocalBuildEnvSchema, process.env, 'extension (local build)');
    return {
      name: '__MSG_extName__',
      short_name: 'TapLens',
      description: '__MSG_extDescription__',
      default_locale: DEFAULT_LOCALE,
      // Least privilege: one host, the content scripts' own origin (no new install warning): the
      // background reads the client's public metagame there (ADR-0026), which does not answer
      // cross-origin requests from an extension page without it. `scripting` (Chromium only, no
      // warning of its own): open game tabs get TapLens back after an install or update (ADR-0060);
      // Firefox injects into open tabs itself.
      permissions: browser === 'firefox' ? ['storage'] : ['storage', 'scripting'],
      host_permissions: [...ENDSTEP_MATCH_PATTERNS],
      // 128: 96×96 artwork + 16 px transparent padding (Chrome Web Store); 64/96 for Firefox (AMO).
      icons: {
        16: 'icon/16.png',
        32: 'icon/32.png',
        48: 'icon/48.png',
        64: 'icon/64.png',
        96: 'icon/96.png',
        128: 'icon/128.png',
      },
      action: { default_title: 'TapLens' },
      // Local unpacked builds only (ADR-0056): a stable id wherever the folder is.
      ...devManifestKey({
        browser,
        key: local.TAPLENS_DEV_MANIFEST_KEY,
        ci: Boolean(process.env.CI) && process.env.CI !== 'false',
      }),
      ...(browser === 'firefox'
        ? {
            browser_specific_settings: {
              gecko: {
                // Add-on id from configuration (AMO listing); omitted in builds that are never signed.
                ...(env.WXT_FIREFOX_ADDON_ID ? { id: env.WXT_FIREFOX_ADDON_ID } : {}),
                strict_min_version: FIREFOX_MIN_VERSION,
                // Anonymous sideboard telemetry is technical data: on Firefox it is sent only after the
                // user grants this optional consent (checked at runtime, fail closed).
                // With the optional account (ADR-0017): e-mail and the player's own game data, also
                // optional and requested in the sign-in click.
                data_collection_permissions: {
                  required: ['none'],
                  optional: [
                    'technicalAndInteraction',
                    ...(env.WXT_ACCOUNT_SYNC ? ['personallyIdentifyingInfo', 'websiteContent'] : []),
                  ],
                },
              },
              // No `gecko_android`: AMO lists an add-on as Android-compatible when the manifest has
              // that key, and TapLens is untested on Firefox for Android (overlay on a phone-sized
              // game client). Add it back only after testing there (release.yml also pins AMO's
              // compatibility to desktop: FIREFOX_COMPATIBILITY).
            },
          }
        : { minimum_chrome_version: '120' }),
    };
  },
  zip: {
    artifactTemplate: 'taplens-{{version}}-{{browser}}.zip',
    sourcesTemplate: 'taplens-{{version}}-sources.zip',
    // The extension builds from workspace packages: archive the monorepo slice (source-archive.ts).
    sourcesRoot: repoRoot,
    includeSources: [...SOURCE_INCLUDE],
    excludeSources: [...SOURCE_EXCLUDE],
    dotSources: true, // .npmrc / .nvmrc (pnpm policy, Node version); .env files stay excluded
  },
  webExt: {
    startUrls: [...ENDSTEP_MATCH_PATTERNS].map((pattern) => pattern.replace('/*', '/')),
  },
});
