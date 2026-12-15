import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { ENDSTEP_ORIGIN } from '@taplens/shared/endstep';
import { expect, test } from './fixtures';

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const expectNoAxeViolations = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target.join(' ')) }))).toEqual([]);
};

const openGame = async (page: Page) => {
  await page.goto(`${ENDSTEP_ORIGIN}/`);
  await expect(page.getByRole('region', { name: 'TapLens' })).toBeVisible();
};

/**
 * Waits for the overlay's open animation (it scales the panel: boxes measured mid-way are off). Only
 * clock-driven animations: a scroll-driven one (the body's bottom fade) follows the scroll position
 * and never "finishes".
 */
const settled = (page: Page) =>
  page
    .locator('taplens-overlay')
    .evaluate((host) =>
      Promise.all(
        (host.shadowRoot?.getAnimations?.() ?? document.getAnimations())
          .filter((a) => a.timeline === document.timeline)
          .map((a) => a.finished.catch(() => a)),
      ),
    );

const tableClicks = (page: Page) => page.locator('#table').getAttribute('data-clicks').then(Number);

test.describe('extension accessibility (axe, zero violations) and usability', () => {
  test('popup: default state and bug-report dialog', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(page.getByText(/No matches yet/)).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: 'Report a bug' }).click();
    await expect(page.getByRole('dialog', { name: 'Report a bug' })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('popup: keyboard only — language switch, dialog opens, Esc closes and focus returns', async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    await page.getByLabel('Language').focus();
    await page.getByLabel('Language').selectOption('es');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es-ES');
    const report = page.getByRole('button', { name: 'Informar de un error' });
    await report.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(':focus')).toHaveCount(1); // focus moved inside the modal
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(report).toBeFocused();
    await page.getByLabel('Idioma').selectOption('auto');
  });

  test('overlay: expanded and collapsed states are accessible', async ({ context }) => {
    const page = await context.newPage();
    await openGame(page);
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Collapse TapLens' }).click();
    await expect(page.getByRole('button', { name: 'Open TapLens' })).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Open TapLens' }).click();
  });

  test('overlay and popup pass axe in Dark, Light and Endstep; the open overlay repaints live', async ({
    context,
    extensionId,
  }) => {
    test.setTimeout(90_000); // 3 themes × (overlay expanded + collapsed + popup) axe audits
    const settings = await context.newPage();
    await settings.goto(`chrome-extension://${extensionId}/popup.html`);
    const setTheme = (theme: string) =>
      settings.evaluate(
        (t) =>
          (
            globalThis as unknown as {
              chrome: { storage: { local: { set: (v: unknown) => Promise<void> } } };
            }
          ).chrome.storage.local.set({ 'dashboard.theme.v1': t }),
        theme,
      );
    const game = await context.newPage();
    await openGame(game);
    const panel = game.getByRole('region', { name: 'TapLens' });
    const background = () => panel.evaluate((el) => getComputedStyle(el).backgroundColor);
    const seen = new Set<string>();

    for (const theme of ['dark', 'light', 'endstep'] as const) {
      await setTheme(theme);
      // No reload: chrome.storage.onChanged reaches the content script and the popup page.
      await expect(game.locator('[data-theme]')).toHaveAttribute('data-theme', theme);
      await expect(settings.locator('html')).toHaveAttribute('data-theme', theme);
      await settled(game);
      seen.add(await background());
      await expectNoAxeViolations(game);
      await game.getByRole('button', { name: 'Collapse TapLens' }).click();
      await expect(game.getByRole('button', { name: 'Open TapLens' })).toBeVisible();
      await expectNoAxeViolations(game);
      await game.getByRole('button', { name: 'Open TapLens' }).click();
      await expect(panel).toBeVisible();
      await expectNoAxeViolations(settings);
    }
    expect(seen.size).toBe(3); // each palette really paints the panel
    await setTheme('dark');
  });

  test('overlay: keyboard reachable, Esc collapses to the icon, focus never lost', async ({ context }) => {
    const page = await context.newPage();
    await openGame(page);
    await page.getByRole('button', { name: 'Collapse TapLens' }).focus();
    await page.keyboard.press('Escape');
    const open = page.getByRole('button', { name: 'Open TapLens' });
    await expect(open).toBeFocused();
    const ring = await open.evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(ring).not.toBe('none');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Collapse TapLens' })).toBeFocused();
    // Overlay keystrokes never leak to the game (isolated events), and the page keeps its keys.
    const leaked = await page.evaluate(() => {
      let count = 0;
      document.addEventListener('keydown', () => count++, true);
      return new Promise<number>((resolve) => setTimeout(() => resolve(count), 50));
    });
    expect(leaked).toBe(0);
  });

  test('overlay never blocks clicks on the game table (pointer-events isolated)', async ({ context }) => {
    const page = await context.newPage();
    await openGame(page);
    const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
    const panel = await page.getByRole('region', { name: 'TapLens' }).boundingBox();
    expect(panel).not.toBeNull();
    const outside = [
      { x: 10, y: viewport.height - 10 },
      { x: viewport.width / 2, y: viewport.height / 2 },
      { x: viewport.width - 10, y: viewport.height / 3 },
      // Just left of and just above the panel: the host element must not cover its surroundings.
      { x: (panel?.x ?? 0) - 6, y: (panel?.y ?? 0) + 20 },
      { x: (panel?.x ?? 0) + 20, y: (panel?.y ?? 0) - 6 },
    ];
    // Every probe point really sits on the table (not on fixture text) before we click it.
    for (const point of outside) {
      expect(
        await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [point.x, point.y] as const),
      ).toBe('table');
    }
    const before = await tableClicks(page);
    for (const point of outside) await page.mouse.click(point.x, point.y);
    expect(await tableClicks(page)).toBe(before + outside.length);

    // Collapsed: only the 48px icon is interactive.
    await page.getByRole('button', { name: 'Collapse TapLens' }).click();
    const icon = await page.getByRole('button', { name: 'Open TapLens' }).boundingBox();
    expect(icon?.width).toBe(48);
    await page.mouse.click((icon?.x ?? 0) - 10, (icon?.y ?? 0) + 24);
    await page.mouse.click((panel?.x ?? 0) + 20, (panel?.y ?? 0) + 20); // where the panel used to be
    expect(await tableClicks(page)).toBe(before + outside.length + 2);
    await page.getByRole('button', { name: 'Open TapLens' }).click();
  });

  test('overlay: drags by the header past a 4 px threshold, stays 8 px inside the viewport, persists, resets', async ({
    context,
  }) => {
    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 720 });
    await openGame(page);
    await settled(page);
    const panel = page.getByRole('region', { name: 'TapLens' });
    const header = panel.locator('header');
    const box = async () => {
      const b = await panel.boundingBox();
      if (!b) throw new Error('overlay not rendered');
      return b;
    };
    const start = await box();
    const h = await header.boundingBox();
    const from = { x: (h?.x ?? 0) + (h?.width ?? 0) / 2, y: (h?.y ?? 0) + (h?.height ?? 0) / 2 };
    await page.mouse.move(from.x, from.y);
    // The game's own handlers never see a press on the drag surface: pointer events stop bubbling
    // inside the shadow root (capture-phase listeners of the page cannot be hidden from, by design).
    await page.evaluate(() => {
      (window as unknown as { leaked: number }).leaked = 0;
      for (const type of ['pointerdown', 'pointerup'])
        document.addEventListener(type, () => (window as unknown as { leaked: number }).leaked++);
    });
    await page.mouse.down();
    await page.mouse.move(from.x - 2, from.y - 2); // below the threshold: no move
    expect(Math.abs((await box()).x - start.x)).toBeLessThanOrEqual(2); // whole-pixel positions on a fractional layout
    await page.mouse.move(from.x - 300, from.y - 150, { steps: 6 });
    await page.mouse.up();
    const moved = await box();
    expect(Math.abs(moved.x - (start.x - 300))).toBeLessThanOrEqual(2); // whole-pixel positions on a fractional layout
    expect(Math.abs(moved.y - (start.y - 150))).toBeLessThanOrEqual(2); // whole-pixel positions on a fractional layout

    // Far beyond the top-left corner: clamped to the 8 px margin.
    await page.mouse.move(from.x - 300, from.y - 150);
    await page.mouse.down();
    await page.mouse.move(-2000, -2000, { steps: 4 });
    await page.mouse.up();
    expect(await box()).toMatchObject({ x: 8, y: 8 });
    expect(await page.evaluate(() => (window as unknown as { leaked: number }).leaked)).toBe(0);

    // Remembered across reloads; arrow keys nudge (Shift = 40 px).
    await page.reload();
    await expect(panel).toBeVisible();
    await settled(page);
    expect(await box()).toMatchObject({ x: 8, y: 8 });
    await panel.getByRole('button', { name: 'Open your TapLens dashboard' }).focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+ArrowDown');
    expect(await box()).toMatchObject({ x: 16, y: 48 });

    // A smaller window clamps it back inside (display only).
    await panel.getByRole('button', { name: 'Open your TapLens dashboard' }).focus();
    for (let i = 0; i < 40; i++) await page.keyboard.press('Shift+ArrowRight');
    await page.setViewportSize({ width: 800, height: 600 });
    await expect.poll(async () => (await box()).x + (await box()).width).toBeLessThanOrEqual(800 - 8);

    // Reset (button), then double-click on the header after a move: back to the bottom-right anchor.
    await panel.getByRole('button', { name: 'Reset position and size' }).click();
    const anchored = await box();
    expect(Math.abs(anchored.x + anchored.width - (800 - 16))).toBeLessThanOrEqual(2); // whole-pixel positions on a fractional layout
    expect(Math.abs(anchored.y + anchored.height - (600 - 16))).toBeLessThanOrEqual(2); // whole-pixel positions on a fractional layout
    await panel.getByRole('button', { name: 'Open your TapLens dashboard' }).focus();
    await page.keyboard.press('Shift+ArrowUp');
    await header.locator('p').first().dblclick();
    expect(Math.abs((await box()).y + (await box()).height - (600 - 16))).toBeLessThanOrEqual(2); // whole-pixel positions on a fractional layout
  });

  test('overlay: the pill drags without expanding, a click still expands it, collapse keeps the corner', async ({
    context,
  }) => {
    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 720 });
    await openGame(page);
    await page.getByRole('button', { name: 'Collapse TapLens' }).click();
    const pill = page.getByRole('button', { name: 'Open TapLens' });
    const p = await pill.boundingBox();
    const center = { x: (p?.x ?? 0) + 24, y: (p?.y ?? 0) + 24 };
    await page.mouse.move(center.x, center.y);
    await page.mouse.down();
    await page.mouse.move(center.x - 400, center.y - 300, { steps: 6 });
    await page.mouse.up();
    await expect(pill).toBeVisible(); // still collapsed
    const parked = await pill.boundingBox();
    expect(Math.abs((parked?.x ?? 0) - ((p?.x ?? 0) - 400))).toBeLessThanOrEqual(2); // whole-pixel positions on a fractional layout
    expect(await pill.evaluate((el) => getComputedStyle(el).cursor)).toBe('grab');

    await pill.click();
    const panel = page.getByRole('region', { name: 'TapLens' });
    await expect(panel).toBeVisible();
    await settled(page);
    // Parked in the bottom-right quarter: the panel grows up and left, its bottom-right corner fixed.
    const open = await panel.boundingBox();
    expect(Math.abs((open?.x ?? 0) + (open?.width ?? 0) - ((parked?.x ?? 0) + 48))).toBeLessThanOrEqual(2); // whole-pixel positions on a fractional layout
    expect(Math.abs((open?.y ?? 0) + (open?.height ?? 0) - ((parked?.y ?? 0) + 48))).toBeLessThanOrEqual(2); // whole-pixel positions on a fractional layout
    await page.getByRole('button', { name: 'Collapse TapLens' }).click();
    const back = await pill.boundingBox();
    expect(Math.abs((back?.x ?? 0) - (parked?.x ?? 0))).toBeLessThanOrEqual(2); // whole-pixel positions on a fractional layout
    expect(Math.abs((back?.y ?? 0) - (parked?.y ?? 0))).toBeLessThanOrEqual(2); // whole-pixel positions on a fractional layout
    await expectNoAxeViolations(page);
  });

  test('overlay: resizes by any edge or corner, persists, collapses under 240×150 and reopens at the last usable size', async ({
    context,
  }) => {
    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 720 });
    await openGame(page);
    await settled(page);
    const panel = page.getByRole('region', { name: 'TapLens' });
    const box = async () => {
      const b = await panel.boundingBox();
      if (!b) throw new Error('overlay not rendered');
      return b;
    };
    const near = (actual: number, expected: number) =>
      expect(Math.abs(actual - expected)).toBeLessThanOrEqual(2); // whole-pixel sizes on a fractional layout
    /** Presses the grip of an edge or corner and drags it by (dx, dy); released unless `hold`. */
    const pull = async (edges: string, dx: number, dy: number, hold = false) => {
      const grip = await panel.locator(`[data-resize="${edges}"]`).boundingBox();
      if (!grip) throw new Error(`no ${edges} grip`);
      const at = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.mouse.move(at.x + dx, at.y + dy, { steps: 6 });
      if (!hold) await page.mouse.up();
    };

    // Subtle affordance: the system resize cursor on each grip.
    for (const [edges, cursor] of [
      ['nw', 'nwse-resize'],
      ['ne', 'nesw-resize'],
      ['e', 'ew-resize'],
      ['s', 'ns-resize'],
    ] as const) {
      expect(
        await panel.locator(`[data-resize="${edges}"]`).evaluate((el) => getComputedStyle(el).cursor),
      ).toBe(cursor);
    }

    // A corner: the opposite corner stays put (here the default bottom-right anchor).
    const start = await box();
    await pull('nw', -200, -150);
    const grown = await box();
    near(grown.width, start.width + 200);
    near(grown.height, start.height + 150);
    near(grown.x + grown.width, start.x + start.width);
    near(grown.y + grown.height, start.y + start.height);

    // Remembered across reloads (chrome.storage.local).
    await page.reload();
    await expect(panel).toBeVisible();
    await settled(page);
    near((await box()).width, grown.width);
    near((await box()).height, grown.height);

    // Narrow: one line per row, nothing overflows the panel or its header.
    await pull('w', grown.width - 250, 0);
    near((await box()).width, 250);
    expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await panel.locator('header').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

    // Under 150 px tall: a hint while held, the pill once released, the last usable size on reopening.
    const usable = await box();
    await pull('n', 0, usable.height - 110, true);
    await expect(panel.getByRole('status')).toHaveText('Release to collapse');
    await page.mouse.up();
    const pill = page.getByRole('button', { name: 'Open TapLens' });
    await expect(pill).toBeVisible();
    expect((await pill.boundingBox())?.width).toBe(48);
    await pill.click();
    await expect(panel).toBeVisible();
    await settled(page);
    near((await box()).width, usable.width);
    near((await box()).height, usable.height);
    await expectNoAxeViolations(page);

    // Reset: the default size (and corner) again.
    await panel.getByRole('button', { name: 'Reset position and size' }).click();
    near((await box()).width, start.width);
    near((await box()).height, start.height);
  });

  test('overlay: the header logo opens the dashboard in a new tab; its logo links to the public site', async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage();
    await openGame(page);
    const logo = page.getByRole('region', { name: 'TapLens' }).getByRole('button', {
      name: 'Open your TapLens dashboard',
    });
    await expect(logo).toHaveAttribute('title', 'Open your TapLens dashboard'); // tooltip
    const [dashboard] = await Promise.all([context.waitForEvent('page'), logo.click()]);
    await expect(dashboard).toHaveURL(`chrome-extension://${extensionId}/dashboard.html`);
    await expect(dashboard.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'TapLens' })).toBeVisible(); // the overlay stays as it was

    const site = dashboard
      .getByRole('link', { name: 'TapLens website (opens in a new tab)' })
      .filter({ hasText: /^TapLens$/, visible: true });
    await expect(site).toHaveAttribute('href', /^https?:\/\/[^/]+\/?$/);
    await expect(site).toHaveAttribute('target', '_blank');
    await expect(site).toHaveAttribute('rel', 'noopener noreferrer');
    await expectNoAxeViolations(dashboard);
  });
});
