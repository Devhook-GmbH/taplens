import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { parseEnv, type WebEnv, WebEnvSchema } from '@taplens/shared/env';
import { DEFAULT_LOCALE, LOCALE_TAGS, LOCALES } from '@taplens/shared/i18n';
import { assertCompleteTranslations } from '@taplens/shared/i18n/schema';
import { overlayLabels } from '@taplens/ui/i18n';
import type { AstroIntegration } from 'astro';
import { defineConfig } from 'astro/config';
import { adminStrings } from './src/admin/i18n';
import { dictionaries } from './src/i18n';
import { metaCorsPlugin } from './src/lib/meta-cors';
import {
  adminHeadersRule,
  completeMetaCsp,
  mergeHashes,
  withSiteFormAction,
  withSiteInlineHashes,
} from './src/lib/security-headers';
import { withXDefault } from './src/lib/sitemap';

// Values come from GitHub `vars.*` in CI or an untracked .env locally — never from source.
// Local dev: an untracked .env is loaded; variables already set (CI) always take precedence.
if (existsSync('.env')) process.loadEnvFile('.env');

/**
 * Configuration gate. `dev`, `build` and `preview` fail fast (before any page renders) if a key is
 * missing or invalid. `sync` — what `astro check` runs — only generates types and needs no values,
 * so type-checking (pre-push hook, CI typecheck) never depends on deployment configuration.
 */
const configGate = (): AstroIntegration & { env: () => WebEnv } => {
  let env: WebEnv | undefined;
  return {
    name: 'taplens:config-gate',
    env: () => {
      if (!env) throw new Error('[env:web] configuration read before astro:config:setup');
      return env;
    },
    hooks: {
      'astro:config:setup': ({ command, updateConfig }) => {
        if (command === 'sync') return;
        env = parseEnv(WebEnvSchema, process.env, 'web');
        updateConfig({ site: env.PUBLIC_SITE_URL });
      },
    },
  };
};
const gate = configGate();

// Zero missing keys/placeholders in any of the 5 languages, or the build stops here.
assertCompleteTranslations('web', dictionaries);
assertCompleteTranslations('admin', adminStrings);
assertCompleteTranslations('overlay', overlayLabels);

export default defineConfig({
  output: 'static',
  trailingSlash: 'never',
  build: { format: 'file', inlineStylesheets: 'auto' },
  compressHTML: true,
  // Shiki emits inline styles that a strict CSP would block; no code blocks on this site anyway.
  markdown: { syntaxHighlight: false },
  prefetch: { prefetchAll: false, defaultStrategy: 'viewport' },
  i18n: {
    locales: [...LOCALES],
    defaultLocale: DEFAULT_LOCALE,
    routing: { prefixDefaultLocale: false },
  },
  security: {
    // Generates per-page script/style hashes in a CSP <meta>; complemented by public/_headers.
    // `is:inline set:html` scripts are not hashed by Astro: taplens:security-headers completes the
    // <meta> of every built page with them.
    csp: true,
  },
  integrations: [
    gate, // first: sets `site` before sitemap and the other integrations read the config
    react(),
    sitemap({
      i18n: { defaultLocale: DEFAULT_LOCALE, locales: { ...LOCALE_TAGS } },
      filter: (page) => !page.includes('/404') && !page.includes('/admin') && !page.includes('/updates'),
      serialize: (item) => withXDefault(item, LOCALE_TAGS[DEFAULT_LOCALE]),
    }),
    {
      // The header CSP must allow the same inline hashes as Astro's <meta> CSP (both are enforced),
      // then /admin gets connect-src to the Supabase project; every other page stays first-party only.
      name: 'taplens:security-headers',
      hooks: {
        'astro:build:done': ({ dir }) => {
          const file = new URL('_headers', dir);
          const pages = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) =>
            f.endsWith('.html'),
          );
          const hashes = mergeHashes(
            pages.map((page) => {
              const url = new URL(page, dir);
              const original = readFileSync(url, 'utf8');
              const { html, hashes: pageHashes } = completeMetaCsp(original);
              if (html !== original) writeFileSync(url, html);
              return pageHashes;
            }),
          );
          const supabaseUrl = gate.env().PUBLIC_SUPABASE_URL;
          const headers = withSiteFormAction(
            withSiteInlineHashes(readFileSync(file, 'utf8'), hashes),
            supabaseUrl,
          );
          writeFileSync(file, headers + adminHeadersRule(headers, supabaseUrl));
        },
      },
    },
  ],
  vite: {
    plugins: [tailwindcss(), metaCorsPlugin()],
    // Like production: only /meta/* is readable cross-origin (metaCorsPlugin). Vite's generic dev
    // CORS runs before plugin middlewares and would answer preflights with its own method list.
    server: { cors: false },
    build: {
      // Small font subsets would otherwise be inlined as data: URIs, which `font-src 'self'` blocks.
      assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined),
    },
  },
});
