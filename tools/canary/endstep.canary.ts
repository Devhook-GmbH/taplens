import { expect, test } from '@playwright/test';
import { CONTRACT_VERSION, ENDSTEP_ORIGIN, PUBLIC_CONTRACT } from '@taplens/shared/endstep';

/**
 * Contract checks against the live site, read-only and unauthenticated (one visit per day).
 * A failure opens a GitHub issue; fix by updating packages/shared/src/endstep/contract.ts.
 */
test.describe(`endstep public contract v${CONTRACT_VERSION}`, () => {
  test('serves the SPA shell over HTTPS', async ({ request }) => {
    const response = await request.get(`${ENDSTEP_ORIGIN}/`);
    expect(response.status(), 'HTTP status').toBe(200);
    expect(response.url(), 'no redirect to another origin').toMatch(new RegExp(`^${ENDSTEP_ORIGIN}/?`));
    const html = await response.text();
    expect(html, 'app root element').toContain(`id="${PUBLIC_CONTRACT.appRoot.slice(1)}"`);
  });

  test('boots the client application', async ({ page }) => {
    await page.goto(`${ENDSTEP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator(PUBLIC_CONTRACT.moduleEntry), 'Vite module entry').toHaveCount(1);
    await expect
      .poll(() => page.locator(`${PUBLIC_CONTRACT.appRoot} > *`).count(), {
        message: 'app renders into the root element',
        timeout: PUBLIC_CONTRACT.bootTimeoutMs,
      })
      .toBeGreaterThan(0);
  });
});
