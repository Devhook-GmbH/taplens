import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BrowserContext, Page } from '@playwright/test';
import { ENDSTEP_ORIGIN } from '@taplens/shared/endstep';
import { expect, test } from './fixtures';

const here = path.dirname(fileURLToPath(import.meta.url));
const gameHtml = readFileSync(path.join(here, '../src/lib/detection/fixtures/endstep-game.html'), 'utf8');
const { frames } = JSON.parse(
  readFileSync(path.join(here, '../../../packages/shared/src/endstep/fixtures/game-stream-bo3.json'), 'utf8'),
) as { frames: Array<{ payload?: { type?: string } }> };
/** Game 1 under way: the recorded stream up to (not including) its outcome. */
const gameOneUnderWay = frames.slice(
  0,
  frames.findIndex((f) => f.payload?.type === 'GAME_OUTCOME'),
);

const gamePage = `<!doctype html><html><head><title>Game</title></head><body><div id="root">${gameHtml}</div>
<script>setTimeout(() => new WebSocket('wss://c1.endstep.cc/play/forge-b-m-1/ws'), 300);</script></body></html>`;

const LOGO = 'Open your TapLens dashboard';

/** Where the dashboard tab sits, read with the extension's own tabs API from inside the dashboard. */
const placement = (dashboard: Page) =>
  dashboard.evaluate(async (origin) => {
    const api = (
      globalThis as unknown as {
        chrome: {
          tabs: {
            getCurrent(): Promise<{ index: number; openerTabId?: number; windowId: number }>;
            query(q: { windowId: number }): Promise<Array<{ id: number; index: number; url?: string }>>;
          };
        };
      }
    ).chrome.tabs;
    const self = await api.getCurrent();
    const game = (await api.query({ windowId: self.windowId })).find((t) => t.url?.startsWith(origin));
    return { opener: self.openerTabId, index: self.index, gameId: game?.id, gameIndex: game?.index };
  }, ENDSTEP_ORIGIN);

/** Clicks the logo with a real pointer (press and release on the spot) and returns the tab it opened. */
const clickLogo = async (context: BrowserContext, page: Page) => {
  const opened = context.waitForEvent('page');
  await page.getByRole('button', { name: LOGO }).click();
  const dashboard = await opened;
  await dashboard.waitForLoadState();
  return dashboard;
};

test.describe('header logo opens the dashboard (ADR-0029)', () => {
  test('waiting for a match: a click opens the dashboard right after the game tab; a drag never does', async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage();
    await page.goto(`${ENDSTEP_ORIGIN}/`);
    await expect(page.getByText('Waiting for a match')).toBeVisible();

    // Dragging by the logo moves the overlay and opens nothing.
    const logo = page.getByRole('button', { name: LOGO });
    const box = await logo.boundingBox();
    if (!box) throw new Error('logo not laid out');
    const pagesBefore = context.pages().length;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x - 120, box.y - 80, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByRole('button', { name: 'Reset position and size' })).toBeVisible();
    await page.waitForTimeout(500);
    expect(context.pages()).toHaveLength(pagesBefore);

    const dashboard = await clickLogo(context, page);
    expect(dashboard.url()).toBe(`chrome-extension://${extensionId}/dashboard.html`);
    await expect(dashboard.getByRole('navigation').first()).toBeVisible();
    const where = await placement(dashboard);
    expect(where.opener).toBe(where.gameId);
    expect(where.index).toBe((where.gameIndex ?? -2) + 1);
  });

  test('during a match: the same logo opens the dashboard', async ({ context, extensionId }) => {
    await context.routeWebSocket(/wss:\/\/c1\.endstep\.cc\/play\/.*\/ws/, async (ws) => {
      for (const frame of gameOneUnderWay) {
        ws.send(JSON.stringify(frame));
        await new Promise((r) => setTimeout(r, 5));
      }
    });
    const page = await context.newPage();
    await page.route(`${ENDSTEP_ORIGIN}/game/**`, (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: gamePage }),
    );
    await page.goto(`${ENDSTEP_ORIGIN}/game/00000000-0000-4000-8000-000000000003`);
    const region = page.getByRole('region', { name: 'TapLens' });
    await expect(region.getByText('Game 1', { exact: false })).toBeVisible({ timeout: 10_000 });

    const dashboard = await clickLogo(context, page);
    expect(dashboard.url()).toBe(`chrome-extension://${extensionId}/dashboard.html`);
    // The game keeps running in its tab: the overlay is still there, in the match.
    await expect(region.getByText('Game 1', { exact: false })).toBeVisible();
  });
});
