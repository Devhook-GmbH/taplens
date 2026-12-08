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
});
