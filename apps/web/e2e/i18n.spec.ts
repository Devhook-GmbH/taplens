import { expect, test } from '@playwright/test';
import { LOCALE_TAGS, LOCALES } from '@taplens/shared/i18n';

test.describe('language detection and switching', () => {
  test.describe('first visit with a German browser', () => {
    test.use({ locale: 'de-DE' });

    test('lands on the German site from the unprefixed URL, keeping the path', async ({ page }) => {
      await page.goto('/privacy');
      await expect(page).toHaveURL(/\/de\/privacy$/);
      await expect(page.locator('html')).toHaveAttribute('lang', 'de-DE');
    });

    test('respects a localized URL opened on purpose', async ({ page }) => {
      await page.goto('/es');
      await expect(page).toHaveURL(/\/es$/);
    });
  });

  test.describe('first visit with an unsupported language', () => {
    test.use({ locale: 'ja-JP' });

    test('falls back to English', async ({ page }) => {
      await page.goto('/');
      await expect(page).toHaveURL(/\/$/);
      await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
    });
  });

  test('the manual switcher changes language, keeps the page and remembers the choice', async ({ page }) => {
    await page.goto('/cookie');
    const switcher = page.locator('[data-lang-switch] summary');
    await switcher.click();
    await page.getByRole('link', { name: 'Italiano' }).click();
    await expect(page).toHaveURL(/\/it\/cookie$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'it-IT');
    // Explicit choice beats the (English) browser language on the next unprefixed visit.
    await page.goto('/');
    await expect(page).toHaveURL(/\/it$/);
  });

  test('every page links all five languages with hreflang and x-default', async ({ page }) => {
    await page.goto('/fr/privacy');
    for (const locale of LOCALES) {
      await expect(page.locator(`link[rel="alternate"][hreflang="${LOCALE_TAGS[locale]}"]`)).toHaveCount(1);
    }
    await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute(
      'href',
      /\/privacy$/,
    );
    await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute('content', 'fr_FR');
    // The support page exists in every language too: its head says so, like the sitemap.
    await page.goto('/de/support');
    await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveAttribute(
      'href',
      /\/support$/,
    );
  });
});
