import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';
import { COVERAGE_FLOOR } from '../../vitest.coverage.ts';

/**
 * Hermetic fixtures (never a local .env, never CI variables). They must be in process.env before
 * WxtVitest() resolves wxt.config.ts, whose `manifest` validates the extension env in this process;
 * `test.env` alone only reaches the test workers.
 */
const TEST_ENV = {
  WXT_SITE_URL: 'https://example.test',
  WXT_API_BASE_URL: 'https://api.example.test',
  WXT_SUPABASE_URL: 'https://db.example.test',
  WXT_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  WXT_BUG_REPORT_URL: 'https://example.test/support',
  WXT_COMPANY_NAME: 'Example Company S.r.l.',
  WXT_COMPANY_URL: 'https://company.example.test',
};
Object.assign(process.env, TEST_ENV);

export default defineConfig({
  plugins: [WxtVitest()],
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['fake-indexeddb/auto', './vitest.setup.ts'],
    // Plus the build/release tooling that lives next to the sources (AMO archive, store assets).
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', '*.test.ts', 'store-assets/**/*.test.ts'],
    // Timing/memory suite runs separately (vitest.perf.config.ts): coverage would distort it.
    exclude: ['src/**/*.perf.test.ts'],
    // Build-time env is validated in wxt.config.ts; unit tests use explicit fixtures instead.
    env: TEST_ENV,
    coverage: {
      enabled: true, // always on: thresholds gate every `pnpm test`, not only CI
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      // Thin glue covered by the Playwright E2E suite (real extension in Chromium).
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/entrypoints/background.ts',
        'src/entrypoints/endstep.content/index.tsx',
        'src/entrypoints/popup/main.tsx',
        'src/components/test-utils.ts',
      ],
      thresholds: COVERAGE_FLOOR,
    },
  },
});
