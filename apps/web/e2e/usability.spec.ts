import { expect, test } from '@playwright/test';
import {
  expectNoHorizontalOverflow,
  focusedElement,
  hydrateIslands,
  isMobileViewport,
  publicPages,
  touchTargetProblems,
} from './helpers';

const MAX_TABS = 150;

/**
 * WebKit runs axe-core and long Tab walks several times slower than Chromium/Firefox on the shared
 * CI heavy lane (4 vCPU, parallel workers): give it 3× the timeout. The gate itself is unchanged —
 * zero violations, every assertion still blocking.
 */
test.slow(({ browserName }) => browserName === 'webkit', 'axe-core / long Tab walks are CPU-heavy on WebKit');

test.describe('keyboard navigation', () => {
  test.skip(({ viewport }) => isMobileViewport(viewport), 'keyboard flows run on the desktop projects');

  for (const path of ['/', '/it/privacy', '/admin']) {
    test(`Tab reaches every control with a visible focus ring and never traps focus: ${path}`, async ({
      page,
    }) => {
      await page.goto(path);
      await hydrateIslands(page);
      // Client-only islands (admin) render after load: wait until main has interactive content.
      await page.locator('main :is(a, button, input, summary)').first().waitFor();
      await page.locator('body').click({ position: { x: 1, y: 1 } });

      const forward: string[] = [];
      for (let i = 0; i < MAX_TABS; i++) {
        await page.keyboard.press('Tab');
        const focused = await focusedElement(page);
        if (!focused) break; // focus left the document: the end of the page was reached, no trap
        expect(focused.visibleRing, `no visible focus indicator on ${focused.key}`).toBe(true);
        if (forward.at(-1) === focused.key) break;
        forward.push(focused.key);
      }
      expect(forward.length, 'no focusable control reached').toBeGreaterThan(2);
      expect(forward.length, 'focus never left the page (possible trap)').toBeLessThan(MAX_TABS);

      // Shift+Tab walks back over the same controls, starting from the last one reached.
      await page.locator('body').click({ position: { x: 1, y: 1 } });
      for (let i = 0; i < forward.length; i++) await page.keyboard.press('Tab');
      const backward: string[] = [];
      for (let i = 0; i < Math.min(5, forward.length - 1); i++) {
        await page.keyboard.press('Shift+Tab');
        const focused = await focusedElement(page);
        if (!focused) break;
        backward.push(focused.key);
      }
      expect(backward).toEqual(forward.slice(0, -1).reverse().slice(0, backward.length));
      expect(backward.length).toBeGreaterThan(0);
    });
  }

  test('skip link moves focus to the main content', async ({ page }) => {
    await page.goto('/es');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Ir al contenido' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#main$/);
  });

  test('Esc closes the language menu and returns focus to its button', async ({ page }) => {
    await page.goto('/');
    const summary = page.locator('[data-lang-switch] summary');
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-lang-switch]')).toHaveAttribute('open', '');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-lang-switch]')).not.toHaveAttribute('open', '');
    await expect(summary).toBeFocused();
  });

  test('the overlay demo is operable by keyboard: columns are not tab stops, Esc collapses, Enter reopens', async ({
    page,
  }) => {
    await page.goto('/');
    await hydrateIslands(page);
    const demo = page.getByRole('region', { name: 'TapLens' });
    // The columns are not scroll regions, so not tab stops. As in game, the body below the header is
    // one keyboard-scrollable region (WCAG 2.1.1), for when the visitor shrinks the panel.
    await expect(demo.getByRole('region', { name: 'My deck' })).not.toHaveAttribute('tabindex');
    await expect(demo.getByRole('region', { name: 'Opponent' })).not.toHaveAttribute('tabindex');
    await expect(demo.getByRole('group')).toHaveCount(1);
    await expect(demo.getByRole('group')).toHaveAttribute('tabindex', '0');
    await page.getByRole('button', { name: 'Collapse TapLens' }).focus(); // focus inside the panel
    await page.keyboard.press('Escape');
    const open = page.getByRole('button', { name: 'Open TapLens' });
    await expect(open).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Collapse TapLens' })).toBeFocused();
  });
});

test.describe('mobile touch usability', () => {
  test.skip(({ viewport }) => !isMobileViewport(viewport), 'touch checks run on the 375×812 projects');

  for (const { locale, path } of publicPages()) {
    test(`targets ≥ 44px (or spaced) and no horizontal overflow: ${path} [${locale}]`, async ({ page }) => {
      await page.goto(path);
      await hydrateIslands(page);
      await expectNoHorizontalOverflow(page);
      // Polled: the demo hydrates on scroll (client:visible) and measures 42 px mid scale-in.
      await expect.poll(() => touchTargetProblems(page)).toEqual([]);
    });
  }

  test('open language menu stays inside the viewport with comfortable targets', async ({ page }) => {
    await page.goto('/de');
    await page.locator('[data-lang-switch] summary').click();
    await expectNoHorizontalOverflow(page);
    expect(await touchTargetProblems(page)).toEqual([]);
  });
});
