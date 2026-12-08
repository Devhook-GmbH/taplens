import { test } from '@playwright/test';
import { LOCALES } from '@taplens/shared/i18n';
import { expectNoAxeViolations, hydrateIslands, publicPages } from './helpers';

/** Blocking WCAG 2.1 AA gate: every page, every language, every engine and viewport. */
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
        await page.locator('section[aria-label] header button').click();
        await expectNoAxeViolations(page);
      });
    });
  }
});
