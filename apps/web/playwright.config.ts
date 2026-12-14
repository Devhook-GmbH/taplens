import { defineConfig, devices } from '@playwright/test';

const port = 4321;

/** Viewports required by the accessibility & usability gate. */
const desktop = { width: 1440, height: 900 };
const mobile = { width: 375, height: 812 };

/**
 * Cross-engine matrix: every spec runs on Chromium, Firefox and WebKit, each on desktop and on a
 * touch-enabled 375×812 phone viewport. (Firefox has no `isMobile` emulation: viewport + touch.)
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // The default (half of os.cpus()) counts the HOST cores: on the fleet's cgroup-limited 4-vCPU heavy
  // slot it starts 4 workers, i.e. 4 browser engines + axe on 4 vCPUs → axe timeouts and Firefox
  // "Page crashed". One worker per 2 vCPUs keeps every engine responsive (docs/self-hosted-runners.md).
  ...(process.env.CI ? { workers: 2 } : {}),
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
    // Deterministic rendering for axe (no element measured mid-animation); motion is reduced, not removed.
    reducedMotion: 'reduce',
    locale: 'en-US',
  },
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'], viewport: desktop } },
    { name: 'chromium-mobile', use: { ...devices['Pixel 7'], viewport: mobile } },
    { name: 'firefox-desktop', use: { ...devices['Desktop Firefox'], viewport: desktop } },
    { name: 'firefox-mobile', use: { ...devices['Desktop Firefox'], viewport: mobile, hasTouch: true } },
    { name: 'webkit-desktop', use: { ...devices['Desktop Safari'], viewport: desktop } },
    { name: 'webkit-mobile', use: { ...devices['iPhone 13 Mini'], viewport: mobile } },
  ],
  webServer: {
    command: `pnpm exec astro preview --port ${port} --ignore-lock`,
    port,
    reuseExistingServer: !process.env.CI,
  },
});
