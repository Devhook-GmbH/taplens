import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.canary\.ts/,
  retries: 2, // tolerate transient network blips; a real contract break fails all attempts
  timeout: 60_000,
  reporter: [['list'], ['json', { outputFile: 'canary-report.json' }]],
  use: {
    ...devices['Desktop Chrome'],
    userAgent: `${devices['Desktop Chrome'].userAgent} TapLens-Canary/1.0`,
    trace: 'retain-on-failure',
  },
});
