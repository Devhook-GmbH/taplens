// Lighthouse CI quality gate (`pnpm --filter @taplens/web lighthouse`, CI job "quality").
// Audits the production build served locally by `astro preview`, with Playwright's Chromium
// (no extra browser download). Mobile emulation + simulated throttling: Lighthouse defaults.
const { chromium } = require('@playwright/test');

const port = 4329;
const origin = `http://localhost:${port}`;
const publicPages = [
  '/',
  '/it',
  '/de',
  '/es',
  '/fr',
  '/privacy',
  '/it/privacy',
  '/de/cookie',
  '/es/cookie',
  '/fr/privacy',
];
const strict = {
  'categories:performance': ['error', { minScore: 0.95 }],
  'categories:accessibility': ['error', { minScore: 1 }],
  'categories:best-practices': ['error', { minScore: 1 }],
  'categories:seo': ['error', { minScore: 1 }],
};
const { 'categories:seo': _seo, ...strictWithoutSeo } = strict;

module.exports = {
  ci: {
    collect: {
      startServerCommand: `pnpm exec astro preview --port ${port} --ignore-lock`,
      startServerReadyPattern: `localhost:${port}`,
      url: [...publicPages, '/admin'].map((path) => `${origin}${path}`),
      numberOfRuns: Number(process.env.LHCI_RUNS ?? 1),
      chromePath: chromium.executablePath(),
      settings: { chromeFlags: '--headless=new --no-sandbox --disable-gpu' },
    },
    assert: {
      assertMatrix: [
        // Public pages: Performance ≥ 95, Accessibility = Best Practices = SEO = 100.
        { matchingUrlPattern: '^(?!.*/admin$).*$', assertions: strict },
        // /admin is noindex on purpose (an SEO "failure" by design): every other category still applies.
        { matchingUrlPattern: '/admin$', assertions: strictWithoutSeo },
      ],
    },
    upload: { target: 'filesystem', outputDir: './lighthouse-report' },
  },
};
