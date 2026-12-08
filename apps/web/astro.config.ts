import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { parseEnv, WebEnvSchema } from '@taplens/shared/env';
import { defineConfig } from 'astro/config';
import { adminHeadersRule } from './src/lib/security-headers';

// Fail the build early (before any page renders) if configuration is missing or invalid.
// Values come from GitHub `vars.*` in CI or an untracked .env locally — never from source.
// Local dev: an untracked .env is loaded; variables already set (CI) always take precedence.
if (existsSync('.env')) process.loadEnvFile('.env');
const env = parseEnv(WebEnvSchema, process.env, 'web');

export default defineConfig({
  site: env.PUBLIC_SITE_URL,
  output: 'static',
  trailingSlash: 'never',
  build: { format: 'file', inlineStylesheets: 'auto' },
  compressHTML: true,
  // Shiki emits inline styles that a strict CSP would block; no code blocks on this site anyway.
  markdown: { syntaxHighlight: false },
  prefetch: { prefetchAll: false, defaultStrategy: 'viewport' },
  i18n: {
    locales: ['it', 'en'],
    defaultLocale: 'it',
    routing: { prefixDefaultLocale: false },
  },
  security: {
    // Generates per-page script/style hashes in a CSP <meta>; complemented by public/_headers.
    csp: true,
  },
  integrations: [
    react(),
    sitemap({
      i18n: { defaultLocale: 'it', locales: { it: 'it-IT', en: 'en-US' } },
      filter: (page) => !page.includes('/404') && !page.includes('/admin'),
    }),
    {
      // /admin needs connect-src to the Supabase project; every other page stays first-party only.
      name: 'taplens:admin-headers',
      hooks: {
        'astro:build:done': ({ dir }) => {
          const file = new URL('_headers', dir);
          appendFileSync(file, adminHeadersRule(readFileSync(file, 'utf8'), env.PUBLIC_SUPABASE_URL));
        },
      },
    },
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
