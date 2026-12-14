import { existsSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import { ENDSTEP_MATCH_PATTERNS } from '@taplens/shared/endstep';
import { ExtensionEnvSchema, parseEnv } from '@taplens/shared/env';
import { DEFAULT_LOCALE, LOCALES } from '@taplens/shared/i18n';
import { assertCompleteTranslations } from '@taplens/shared/i18n/schema';
import { overlayLabels } from '@taplens/ui/i18n';
import { defineConfig } from 'wxt';
import { extensionMessages, storeMessagesJson } from './src/locales';
import { accountMessages } from './src/locales/account';

// Local dev reads an untracked .env; CI injects GitHub `vars.*` (already-set variables win).
if (existsSync('.env')) process.loadEnvFile('.env');

/** Firefox ≥ 140 (desktop) / ≥ 142 (Android): built-in data-consent API (`data_collection_permissions`). */
const FIREFOX_MIN_VERSION = '140.0';
const FIREFOX_ANDROID_MIN_VERSION = '142.0';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  // Explicit imports only: easier to read, grep and refactor than auto-imports.
  imports: false,
  // One MV3 code base for every target: Chromium (Chrome/Edge/Brave) and Firefox.
  manifestVersion: 3,
  vite: () => ({ plugins: [tailwindcss()] }),
  hooks: {
    // Fail fast before bundling (dev and build). `wxt prepare` (postinstall) needs no configuration.
    'build:before': () => {
      parseEnv(ExtensionEnvSchema, process.env, 'extension');
      assertCompleteTranslations('extension', extensionMessages);
      assertCompleteTranslations('account', accountMessages);
      assertCompleteTranslations('overlay', overlayLabels);
    },
    // Store listing in 5 languages, generated from the type-checked dictionaries (single source).
    'build:publicAssets': (_wxt, files) => {
      for (const locale of LOCALES) {
        files.push({ relativeDest: `_locales/${locale}/messages.json`, contents: storeMessagesJson(locale) });
      }
    },
  },
  manifest: ({ browser }) => {
    const env = parseEnv(ExtensionEnvSchema, process.env, 'extension');
    return {
      name: '__MSG_extName__',
      short_name: 'TapLens',
      description: '__MSG_extDescription__',
      default_locale: DEFAULT_LOCALE,
      // Least privilege: content-script matches grant page access; nothing else is requested.
      permissions: ['storage'],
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
              gecko_android: { strict_min_version: FIREFOX_ANDROID_MIN_VERSION },
            },
          }
        : { minimum_chrome_version: '120' }),
    };
  },
  zip: {
    artifactTemplate: 'taplens-{{version}}-{{browser}}.zip',
  },
  webExt: {
    startUrls: [...ENDSTEP_MATCH_PATTERNS].map((pattern) => pattern.replace('/*', '/')),
  },
});
