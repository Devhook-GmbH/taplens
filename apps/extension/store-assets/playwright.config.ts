import { defineConfig } from '@playwright/test';

/**
 * Store screenshot generator (dev/CI utility, not a test suite and never bundled): drives the real
 * built extension, so one worker and no retries. See generate.spec.ts.
 */
export default defineConfig({
  testDir: '.',
  testMatch: 'generate.spec.ts',
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: '../test-results/store-assets',
});
