import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  // Extensions need a persistent context: run serially, one worker.
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { trace: 'retain-on-failure' },
});
