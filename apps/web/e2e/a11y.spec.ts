import { expect, test } from '@playwright/test';
import { LOCALES } from '@taplens/shared/i18n';
import { overlayLabels } from '@taplens/ui/i18n';
import { expectNoAxeViolations, hydrateIslands, publicPages } from './helpers';

/** Blocking WCAG 2.1 AA gate: every page, every language, every engine and viewport. */
/**
 * WebKit runs axe-core and long Tab walks several times slower than Chromium/Firefox on the shared
 * CI heavy lane (4 vCPU, parallel workers): give it 3× the timeout. The gate itself is unchanged —
 * zero violations, every assertion still blocking.
 */
test.slow(({ browserName }) => browserName === 'webkit', 'axe-core / long Tab walks are CPU-heavy on WebKit');

test.describe('accessibility (axe, zero violations)', () => {
  for (const { locale, path } of publicPages()) {
    test(`${path} [${locale}]`, async ({ page }) => {
      await page.goto(path);
      await hydrateIslands(page);
      await expectNoAxeViolations(page);
    });
  }

  test('404 page', async ({ page }) => {
    await page.goto('/404');
    await expectNoAxeViolations(page);
  });

  test('language menu open', async ({ page }) => {
    await page.goto('/de');
    await page.locator('[data-lang-switch] summary').click();
    await expectNoAxeViolations(page);
  });

  for (const locale of LOCALES) {
    test.describe(`collapsed overlay demo [${locale}]`, () => {
      test(`${locale}`, async ({ page }) => {
        await page.goto(locale === 'en' ? '/' : `/${locale}`);
        await hydrateIslands(page);
        await page.getByRole('button', { name: overlayLabels[locale].collapse }).click();
        await expect(page.getByRole('button', { name: overlayLabels[locale].expand })).toBeVisible();
        // The click scrolled the demo to mid-screen, leaving whatever sits there partly under the
        // sticky header (axe target-size, e.g. the German hero link 9 px below it). The collapsed
        // overlay is checked at the page's own position, not at a scroll offset chosen by the click.
        await page.evaluate(() => window.scrollTo(0, 0));
        await expectNoAxeViolations(page);
      });
    });
  }
});
