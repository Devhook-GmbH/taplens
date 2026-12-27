import { expect, test } from '@playwright/test';
import { FEATURE_AVAILABILITY, FREE_PLAN_AVAILABILITY } from '../src/lib/availability';
import { CTA_PLACEMENTS } from '../src/lib/campaign';
import { expectNoHorizontalOverflow, hydrateIslands, isMobileViewport } from './helpers';

test.describe('landing page', () => {
  test('renders hero, CTA and legal footer (EN default, IT localized)', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/TapLens/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Play the game.');
    await expect(page.locator('[data-cta="hero"]')).toHaveAttribute('href', /^https:\/\//);
    await expect(page.getByTestId('company-legal')).toContainText(/VAT IT\d{11}/);
    // Positioning: compatibility statement with a direct link to the game client.
    await expect(page.getByTestId('endstep-link')).toHaveAttribute('href', 'https://endstep.cc');

    await page.goto('/it');
    await expect(page.locator('html')).toHaveAttribute('lang', 'it-IT');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Gioca la partita.');
    await expect(page.getByTestId('company-legal')).toContainText(/P\.IVA IT\d{11}/);
  });

  test('store CTAs carry campaign attribution in plain links: no cookie', async ({ page }) => {
    await page.goto('/es');
    for (const placement of CTA_PLACEMENTS) {
      const href = await page.locator(`[data-cta="${placement}"]`).getAttribute('href');
      const url = new URL(href ?? '');
      expect(url.protocol, placement).toBe('https:');
      expect(url.searchParams.get('utm_medium'), placement).toBe('landing');
      expect(url.searchParams.get('utm_campaign'), placement).toBe(placement);
      expect(url.searchParams.get('utm_content'), placement).toBe('es');
    }
    expect(await page.context().cookies()).toEqual([]);
  });

  test('add-to-browser buttons open the store of the visitor’s browser; both stores stay named', async ({
    page,
    browserName,
  }) => {
    await page.goto('/de');
    // Firefox installs from Firefox Add-ons; Chromium (and the unsupported WebKit) from the Chrome Web Store.
    const host = browserName === 'firefox' ? 'addons.mozilla.org' : 'chromewebstore.google.com';
    for (const placement of ['header', 'hero', 'pricing-free']) {
      await expect
        .poll(
          async () =>
            new URL((await page.locator(`[data-cta="${placement}"]`).getAttribute('href')) ?? '').host,
        )
        .toBe(host);
    }
    const stores = page.getByTestId('store-links');
    await expect(stores.locator('[data-cta="hero-chrome"]')).toHaveAttribute(
      'href',
      /chromewebstore\.google\.com/,
    );
    await expect(stores.locator('[data-cta="hero-firefox"]')).toHaveAttribute('href', /addons\.mozilla\.org/);
    await expect(stores.locator('[data-cta="hero-firefox"]')).toHaveText('Add-ons für Firefox');
  });

  test('support page: steps, e-mail fallback and the way back, in every language', async ({ page }) => {
    await page.goto('/fr/support');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Assistance');
    await expect(page.getByTestId('support-email')).toHaveAttribute(
      'href',
      /^mailto:[^?]+\?subject=Assistance%20TapLens$/,
    );
    await page.goto('/support');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Support');
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Support' })).toHaveAttribute(
      'href',
      '/support',
    );
  });

  test('ships SEO metadata and valid, localized JSON-LD', async ({ page }) => {
    await page.goto('/de');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/de$/);
    const raw = await page.locator('script[type="application/ld+json"]').textContent();
    const graph = JSON.parse(raw ?? '{}')['@graph'] as Array<{ '@type': string; inLanguage?: string }>;
    expect(graph.map((node) => node['@type'])).toEqual(
      expect.arrayContaining(['SoftwareApplication', 'FAQPage', 'Organization']),
    );
    expect(graph.find((node) => node['@type'] === 'SoftwareApplication')?.inLanguage).toBe('de-DE');
  });

  test('the live overlay demo collapses to an icon and expands', async ({ page }) => {
    await page.goto('/');
    // Astro drops the `ssr` attribute once the island has hydrated.
    await hydrateIslands(page);
    const panel = page.getByRole('region', { name: 'TapLens' });
    await expect(panel).toBeVisible();
    await page.getByRole('button', { name: 'Collapse TapLens' }).click();
    await expect(panel).toBeHidden();
    await page.getByRole('button', { name: 'Open TapLens' }).click();
    await expect(panel).toBeVisible();
    // Two columns at once: my deck with draw odds, the opponent with the archetype estimate.
    await expect(panel.getByRole('region', { name: 'My deck' })).toContainText('Counterspell');
    await expect(panel.getByRole('region', { name: 'Opponent' })).toContainText('Mono-Red Aggro');
    // Placed in its frame like in game: it has the move handle (drag, arrow keys).
    await expect(panel.getByRole('button', { name: 'Move TapLens' })).toBeVisible();
    // The ◆ caption under the cards seen is gone (ADR-0038); the ◆ keeps its accessible name.
    await expect(panel).not.toContainText('Signature card:');
  });

  test('reduced motion shows the hero at once: no staggered delay holds it hidden, blurred and scaled', async ({
    page,
  }) => {
    // The suite runs with reducedMotion: 'reduce' (playwright.config.ts). A delay left on a `both`-fill
    // entrance keeps its first keyframe (opacity 0, scale .96) until it pops in, and geometry read in
    // that window is off by the scale (the CI flake of the sideways-shift test below).
    await page.goto('/');
    const staggered = [
      page.getByRole('heading', { level: 1 }),
      page.locator('figure').filter({ has: page.locator('[data-demo-frame]') }),
    ];
    for (const element of staggered) {
      expect(await element.evaluate((e) => getComputedStyle(e).animationDelay)).toBe('0s');
    }
  });

  test('reduced motion scrolls at once: no smooth glide under the see-through sticky header', async ({
    page,
  }) => {
    await page.goto('/');
    // A glide leaves content moving under the translucent header while axe measures its contrast.
    const scroll = await page.evaluate(() => {
      window.scrollTo(0, 600);
      return [getComputedStyle(document.documentElement).scrollBehavior, window.scrollY];
    });
    expect(scroll).toEqual(['auto', 600]);
  });

  test('scrolling a demo control into view never shifts the hero sideways (clipped, not scrollable)', async ({
    page,
  }) => {
    await page.goto('/');
    await hydrateIslands(page);
    const frame = page.locator('[data-demo-frame]');
    const x = async () => (await frame.boundingBox())?.x;
    const before = await x();
    // What find-in-page, focus moves or a test runner's click retries do: centre a control near the frame's edge.
    await page.getByRole('button', { name: 'Collapse TapLens' }).click();
    await page
      .getByRole('button', { name: 'Open TapLens' })
      .evaluate((pill) => pill.scrollIntoView({ block: 'center', inline: 'center' }));
    expect(await frame.evaluate((f) => [f.scrollLeft, f.closest('section')?.scrollLeft])).toEqual([0, 0]);
    expect(await x()).toBeCloseTo(before ?? Number.NaN, 0);
  });

  test('the live overlay demo resizes by edges and corners, stays inside its frame, and shrinks to the lens', async ({
    page,
  }) => {
    // Six real pointer gestures with scrolls in between: WebKit mobile under full parallel load needs > 30 s.
    test.slow();
    await page.goto('/');
    await hydrateIslands(page);
    const frame = page.locator('[data-demo-frame]');
    const panel = page.getByRole('region', { name: 'TapLens' });
    const grip = (edges: string) => panel.locator(`[data-resize="${edges}"]`);
    /** Presses a grip and releases it at `to` (in the viewport: pointer events outside it are not sent). */
    const drag = async (edges: string, to: (grip: { x: number; y: number }) => { x: number; y: number }) => {
      await grip(edges).scrollIntoViewIfNeeded();
      const box = await grip(edges).boundingBox();
      if (!box) throw new Error(`no ${edges} grip`);
      const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const end = to(from);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(end.x, end.y, { steps: 8 });
      await page.mouse.up();
    };
    const inside = async () => {
      const f = await frame.boundingBox();
      const p = await panel.boundingBox();
      if (!f || !p) throw new Error('no frame or panel');
      // 8 px from every side of the frame, at most (sub-pixel rounding aside).
      expect(p.x).toBeGreaterThanOrEqual(f.x + 7.5);
      expect(p.y).toBeGreaterThanOrEqual(f.y + 7.5);
      expect(p.x + p.width).toBeLessThanOrEqual(f.x + f.width - 7.5);
      expect(p.y + p.height).toBeLessThanOrEqual(f.y + f.height - 7.5);
      return p;
    };

    const before = await inside();
    // Widened far past the frame's left edge: it stops inside the frame, the page never scrolls sideways.
    await drag('w', ({ y }) => ({ x: 1, y }));
    const widened = await inside();
    expect(widened.width).toBeGreaterThan(before.width);
    await expectNoHorizontalOverflow(page);

    // Shrunk by a corner under 240×150: it collapses to the lens, which reopens it at its last usable size.
    await drag('se', ({ x, y }) => ({ x: x - widened.width + 100, y: Math.max(5, y - widened.height + 60) }));
    await expect(panel).toBeHidden();
    await page.getByRole('button', { name: 'Open TapLens' }).click();
    await expect(panel).toBeVisible();
    // Measured once the open animation (a short scale-in) has settled.
    await expect
      .poll(async () => Math.round((await panel.boundingBox())?.width ?? 0))
      .toBe(Math.round(widened.width));
    await inside();
    // Reset (shown once it was resized; here from the keyboard, as nothing covers a focused control)
    // restores the default size and corner: no inline size or place is left.
    await panel.getByRole('button', { name: 'Reset position and size' }).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => panel.evaluate((element) => (element as HTMLElement).style.cssText)).toBe('');
    await inside();
  });

  test('"About" section presents the company, reachable from the header', async ({ page }) => {
    await page.goto('/it');
    const about = page.locator('#about');
    await expect(about.getByRole('heading', { level: 2, name: 'Chi siamo' })).toBeVisible();
    await expect(about.getByTestId('about-company')).toHaveAttribute('href', /^https:\/\//);
    await expect(about.getByRole('link', { name: /Scrivici/ })).toHaveAttribute('href', /^mailto:/);
    // The header nav is desktop-only (md:flex); phones reach #about by scrolling.
    if (!isMobileViewport(page.viewportSize())) {
      await page.getByRole('navigation').getByRole('link', { name: 'Chi siamo' }).click();
      await expect(page).toHaveURL(/\/it\/#about$/);
    }
  });

  test('one free plan, no paid tier, unreleased features labelled "Coming soon"', async ({ page }) => {
    await page.goto('/es');
    const pricing = page.locator('#pricing');
    await expect(pricing.locator('article')).toHaveCount(1);
    await expect(pricing).not.toContainText(/\bPro\b|1,99|Lifetime/);
    // Badges follow the release switches: shipped features carry none, unreleased ones say so.
    const unreleased = (list: readonly string[]) => list.filter((a) => a !== 'live').length;
    await expect(pricing.locator('[data-soon]')).toHaveCount(unreleased(FREE_PLAN_AVAILABILITY));
    await expect(pricing.locator('[data-soon]').first()).toHaveText('Próximamente');
    await expect(page.locator('#features [data-soon]')).toHaveCount(unreleased(FEATURE_AVAILABILITY));
  });

  test('FAQ works without JavaScript semantics (native details)', async ({ page }) => {
    await page.goto('/fr');
    const first = page.locator('#faq details').first();
    await first.locator('summary').click();
    await expect(first).toHaveAttribute('open', '');
  });

  test('serves llms.txt, robots.txt and a multilingual sitemap', async ({ request }) => {
    const llms = await (await request.get('/llms.txt')).text();
    expect(llms).toMatch(/^# TapLens/);
    expect(llms).toContain('## Languages');
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toContain('Sitemap:');
    expect(robots).toContain('User-agent: ClaudeBot');
    const full = await (await request.get('/llms-full.txt')).text();
    expect(full).toMatch(/^# TapLens/);
    expect(full).toContain('## Privacy Policy');
    const sitemap = await (await request.get('/sitemap-0.xml')).text();
    for (const lang of ['en-US', 'it-IT', 'de-DE', 'es-ES', 'fr-FR'])
      expect(sitemap).toContain(`hreflang="${lang}"`);
    expect(sitemap).not.toContain('security.txt');
    const security = await request.get('/.well-known/security.txt');
    expect(security.status()).toBe(200);
    const securityText = await security.text();
    expect(securityText).toMatch(/^Contact: /m);
    expect(securityText).toMatch(/^Expires: \d{4}-\d{2}-\d{2}T00:00:00\.000Z$/m);
  });

  test('the header links the source code like the footer: desktop-only icon, never on phones', async ({
    page,
  }) => {
    await page.goto('/fr');
    const footerSource = page.locator('footer a[href*="://"]', { hasText: 'Apache-2.0' });
    const headerSource = page.getByTestId('header-source');
    // Both follow PUBLIC_SOURCE_REPO_URL: an unconfigured build shows neither.
    if ((await footerSource.count()) === 0) {
      await expect(headerSource).toHaveCount(0);
      return;
    }
    await expect(headerSource).toHaveAttribute('href', (await footerSource.getAttribute('href')) ?? '');
    if (isMobileViewport(page.viewportSize())) {
      await expect(headerSource).toBeHidden();
    } else {
      await expect(
        page
          .getByRole('navigation', { name: 'Principal' })
          .getByRole('link', { name: 'Code source (Apache-2.0)' }),
      ).toBeVisible();
    }
  });

  test('legal pages exist in every language with the legal-review note', async ({ page }) => {
    for (const path of ['/privacy', '/it/privacy', '/de/cookie', '/es/privacy', '/fr/cookie']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('note')).toBeVisible();
    }
  });

  test('emits no console errors (CSP, hydration)', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
    page.on('pageerror', (err) => errors.push(err.message));
    for (const path of ['/', '/es', '/de/privacy']) {
      await page.goto(path);
      await hydrateIslands(page);
    }
    expect(errors).toEqual([]);
  });
});
