import { existsSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import { ENDSTEP_MATCH_PATTERNS } from '@taplens/shared/endstep';
import { ExtensionEnvSchema, parseEnv } from '@taplens/shared/env';
import { defineConfig } from 'wxt';

// Local dev reads an untracked .env; CI injects GitHub `vars.*` (already-set variables win).
if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  // Explicit imports only: easier to read, grep and refactor than auto-imports.
  imports: false,
  vite: () => ({ plugins: [tailwindcss()] }),
  hooks: {
    // Fail fast before bundling (dev and build). `wxt prepare` (postinstall) needs no configuration.
    'build:before': () => {
      parseEnv(ExtensionEnvSchema, process.env, 'extension');
    },
  },
  manifest: {
    name: '__MSG_extName__',
    short_name: 'TapLens',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    // Least privilege: content-script matches grant page access; nothing else is requested.
    permissions: ['storage'],
    icons: { 16: 'icon/16.png', 32: 'icon/32.png', 48: 'icon/48.png', 128: 'icon/128.png' },
    action: { default_title: 'TapLens' },
    minimum_chrome_version: '120',
  },
  zip: {
    artifactTemplate: 'taplens-{{version}}-{{browser}}.zip',
  },
  webExt: {
    startUrls: [...ENDSTEP_MATCH_PATTERNS].map((pattern) => pattern.replace('/*', '/')),
  },
});
