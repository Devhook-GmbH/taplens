import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('landing page', () => {
  test('renders hero, CTA and legal footer (IT)', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/TapLens/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'it-IT');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Gioca la partita.');
    await expect(page.locator('[data-cta="hero"]')).toHaveAttribute('href', /^https:\/\//);
    await expect(page.getByTestId('company-legal')).toContainText(/P\.IVA IT\d{11}/);
  });

  test('ships SEO metadata and valid JSON-LD', async ({ page }) => {
    await page.goto('/en');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/en$/);
    await expect(page.locator('link[hreflang="it"]')).toHaveCount(1);
    const raw = await page.locator('script[type="application/ld+json"]').textContent();
    const graph = JSON.parse(raw ?? '{}')['@graph'] as Array<{ '@type': string }>;
    expect(graph.map((node) => node['@type'])).toEqual(
      expect.arrayContaining(['SoftwareApplication', 'FAQPage', 'Organization']),
    );
  });

  test('the live overlay demo collapses to an icon and expands', async ({ page }) => {
    await page.goto('/en');
    // Astro drops the `ssr` attribute once the island has hydrated.
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    const panel = page.getByRole('region', { name: 'TapLens' });
    await expect(panel).toBeVisible();
    await page.getByRole('button', { name: 'Collapse TapLens' }).click();
    await expect(panel).toBeHidden();
    await page.getByRole('button', { name: 'Open TapLens' }).click();
    await expect(panel).toBeVisible();
    await page.getByRole('tab', { name: 'My draws' }).click();
    await expect(page.getByText('Counterspell')).toBeVisible();
  });

  test('FAQ works without JavaScript semantics (native details)', async ({ page }) => {
    await page.goto('/en');
    const first = page.locator('#faq details').first();
    await first.locator('summary').click();
    await expect(first).toHaveAttribute('open', '');
  });

  test('serves llms.txt, robots.txt and sitemap', async ({ request }) => {
    const llms = await request.get('/llms.txt');
    expect(llms.ok()).toBe(true);
    expect(await llms.text()).toMatch(/^# TapLens/);
    expect(await (await request.get('/robots.txt')).text()).toContain('Sitemap:');
    expect((await request.get('/sitemap-index.xml')).ok()).toBe(true);
  });

  test('legal pages are reachable', async ({ page }) => {
    for (const path of ['/privacy', '/cookie']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    }
  });

  for (const path of ['/', '/en', '/privacy']) {
    test(`has no serious accessibility violations on ${path}`, async ({ page }) => {
      await page.goto(path);
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
      const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(
        serious,
        JSON.stringify(
          serious.map((v) => [v.id, v.nodes.map((n) => n.target)]),
          null,
          2,
        ),
      ).toEqual([]);
    });
  }

  test('emits no console errors (CSP, hydration)', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/en');
    await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Collapse TapLens' }).click();
    expect(errors).toEqual([]);
  });
});
