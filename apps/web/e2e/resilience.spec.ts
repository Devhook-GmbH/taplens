import { expect, test } from '@playwright/test';

test.describe('landing page — unhappy paths', () => {
  test('unknown URLs get the branded 404 page with a way back', async ({ page }) => {
    const response = await page.goto('/this-page-does-not-exist');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fuori fuoco.');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    await page.getByRole('link', { name: 'Torna alla home' }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test.describe('with JavaScript disabled', () => {
    test.use({ javaScriptEnabled: false });

    test('content, CTA, FAQ and the server-rendered demo still work', async ({ page }) => {
      await page.goto('/en');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('[data-cta="hero"]')).toHaveAttribute('href', /^https:\/\//);
      await expect(page.getByRole('region', { name: 'TapLens' })).toBeVisible(); // SSR fallback of the island
      const faq = page.locator('#faq details').first();
      await faq.locator('summary').click();
      await expect(faq).toHaveAttribute('open', '');
    });
  });

  test('stays usable when the interactive demo bundle fails to load (network error)', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.route('**/_astro/*.js', (route) => route.abort('failed'));

    await page.goto('/en');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'TapLens' })).toBeVisible();
    await page.locator('#faq details').first().locator('summary').click();
    await expect(page.locator('#faq details').first()).toHaveAttribute('open', '');
    expect(pageErrors).toEqual([]);
  });

  test('renders with system fonts when web fonts fail to load', async ({ page }) => {
    await page.route('**/*.woff2', (route) => route.abort('failed'));
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const box = await page.getByRole('heading', { level: 1 }).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThan(40);
  });
});
