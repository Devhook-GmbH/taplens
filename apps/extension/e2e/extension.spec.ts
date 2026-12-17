import { ENDSTEP_ORIGIN } from '@taplens/shared/endstep';
import { expect, test } from './fixtures';

test.describe('TapLens extension', () => {
  test('injects the overlay on the game client and collapses it to an icon (persisted)', async ({
    context,
  }) => {
    const page = await context.newPage();
    await page.goto(`${ENDSTEP_ORIGIN}/`);

    const host = page.locator('taplens-overlay');
    await expect(host).toBeAttached();

    // Playwright pierces open shadow roots.
    const panel = page.getByRole('region', { name: 'TapLens' });
    await expect(panel).toBeVisible();
    await expect(page.getByText('Waiting for a match')).toBeVisible();

    await page.getByRole('button', { name: 'Collapse TapLens' }).click();
    await expect(page.getByRole('button', { name: 'Open TapLens' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('button', { name: 'Open TapLens' })).toBeVisible();
    await expect(panel).toBeHidden();

    // Overlay styles must not leak into the host page.
    await expect(page.getByRole('heading', { name: 'Lobby fixture' })).toHaveCSS('font-family', /sans-serif/);
  });

  test('does not inject on other sites', async ({ context }) => {
    await context.route('https://example.org/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>other</body></html>' }),
    );
    const page = await context.newPage();
    await page.goto('https://example.org/');
    await page.waitForTimeout(500);
    await expect(page.locator('taplens-overlay')).toHaveCount(0);
  });

  test('popup shows empty stats, telemetry switch and a sanitized bug-report snapshot', async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);

    await expect(page.getByText(/No matches yet/)).toBeVisible();

    // Opt-in: off on a fresh install, on only after an explicit click.
    const telemetry = page.getByRole('switch');
    await expect(telemetry).toHaveAttribute('aria-checked', 'false');
    await telemetry.click();
    await expect(telemetry).toHaveAttribute('aria-checked', 'true');

    await page.getByRole('button', { name: 'Report a bug' }).click();
    const snapshot = JSON.parse((await page.locator('pre').textContent()) ?? '{}');
    expect(snapshot).toMatchObject({ browser: 'chrome', matchesStored: 0 });
    expect(Object.keys(snapshot)).not.toContain('url');
  });

  test('sending a bug report fails gracefully when the backend is unreachable', async ({
    context,
    extensionId,
  }) => {
    // E2E builds point the API at a closed local port (see ci.yml): the send must fail without
    // crashing, keep the retry and offer the manual fallback.
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    await page.getByRole('button', { name: 'Report a bug' }).click();
    await page.getByLabel('What happened? (optional)').fill('Overlay froze, mail me at me@example.com');
    await page.getByRole('button', { name: 'Send report' }).click();
    await expect(page.getByRole('alert')).toContainText('Sending failed');
    await expect(page.getByRole('button', { name: 'Send report' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Copy & open the support page' })).toBeVisible();
  });
});
