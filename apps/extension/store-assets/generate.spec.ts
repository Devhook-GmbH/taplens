import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type BrowserContext,
  chromium,
  expect,
  type Page,
  test,
  type WebSocketRoute,
} from '@playwright/test';
import { ENDSTEP_ORIGIN } from '@taplens/shared/endstep';
import { LOCALE_TAGS, LOCALES, type Locale } from '@taplens/shared/i18n';
import { overlayLabels } from '@taplens/ui/i18n';
import { COPY, type ShotKey } from './copy';
import { toOpaqueRgbPng } from './png';
import {
  ACTIVE_DECK,
  backupText,
  betweenGamesFrames,
  GUIDE,
  game1Frames,
  restOfMatchFrames,
} from './scenario';
import { boardParts, type StageBoard, shotHtml, stageHtml, tileHtml } from './templates';

/**
 * Store screenshots, rendered by the REAL built extension (.output/chrome-mv3): history and decks
 * go through `backup:import`, the guide through `guide:save`, and the match through the real
 * MAIN-world tap on a synthetic game socket. Nothing reaches endstep.cc or any backend.
 *
 *   pnpm --filter @taplens/extension build:chrome
 *   pnpm --filter @taplens/extension store:assets            # all 5 languages
 *   STORE_LOCALES=en pnpm --filter @taplens/extension store:assets
 *
 * Output: apps/extension/store-assets/png/<locale>/ — 5 × 1280×800 + promo tile 440×280, 24-bit
 * PNG without alpha (checked on write).
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(here, '../.output/chrome-mv3');
const outRoot = path.join(here, 'png');

const SHOT = { width: 1280, height: 800 } as const;
const TILE = { width: 440, height: 280 } as const;
/**
 * Game page viewport: same aspect as the screenshot's capture box (740×672). Wide enough that the
 * two-column overlay (36rem) leaves the board visible beside it.
 */
const STAGE = { width: 880, height: 799 } as const;
/** Below the 3-column breakpoint (one column, full-width bars), same aspect as the capture box. */
const DASHBOARD = { width: 1000, height: 908 } as const;

const FILES: Record<ShotKey, string> = {
  overlay: '01-live-overlay.png',
  draws: '02-draw-odds.png',
  archetype: '03-archetype.png',
  sideboard: '04-sideboard-guide.png',
  dashboard: '05-dashboard.png',
};

const wanted = (process.env.STORE_LOCALES ?? LOCALES.join(','))
  .split(',')
  .map((l) => l.trim())
  .filter((l): l is Locale => (LOCALES as readonly string[]).includes(l));

/** Calls the real background through the @webext-core/messaging wire format. */
const rpc = async <T>(page: Page, type: string, data?: unknown): Promise<T> => {
  const reply = await page.evaluate(
    ([t, d]) =>
      new Promise<{ res?: unknown; err?: unknown }>((resolve) =>
        (
          globalThis as unknown as {
            chrome: { runtime: { sendMessage: (m: unknown, cb: (r: { res?: unknown }) => void) => void } };
          }
        ).chrome.runtime.sendMessage({ id: 1, type: t, data: d, timestamp: Date.now() }, resolve),
      ),
    [type, data] as const,
  );
  if (reply.err) throw new Error(`${type} failed`);
  return reply.res as T;
};

const setStorage = (page: Page, values: Record<string, unknown>) =>
  page.evaluate(
    (v) =>
      (
        globalThis as unknown as { chrome: { storage: { local: { set: (x: unknown) => Promise<void> } } } }
      ).chrome.storage.local.set(v),
    values,
  );

const BOARDS: Record<'game1' | 'between' | 'end', StageBoard> = {
  game1: {
    opponent: ['Island', 'Swamp', 'Island', 'Tolarian Terror'],
    own: ['Mountain', 'Great Furnace', 'Mountain', 'Monastery Swiftspear', 'Ornithopter'],
    opponentHand: 5,
    ownHand: 3,
  },
  between: { opponent: [], own: [], opponentHand: 7, ownHand: 7 },
  end: {
    opponent: ['Island', 'Gurmag Angler'],
    own: ['Mountain', 'Great Furnace', 'Goblin Bushwhacker'],
    opponentHand: 4,
    ownHand: 2,
  },
};

const redraw = (page: Page, board: StageBoard) =>
  page.evaluate((parts) => {
    for (const [id, html] of Object.entries(parts)) {
      const el = document.getElementById(id.replace(/([A-Z])/g, '-$1').toLowerCase());
      if (el) el.innerHTML = html;
    }
  }, boardParts(board));

const send = async (ws: WebSocketRoute, frames: readonly unknown[]) => {
  for (const frame of frames) {
    ws.send(JSON.stringify(frame));
    await new Promise((r) => setTimeout(r, 4));
  }
};

/**
 * Waits until the UI settled, then captures the viewport. The browser runs with reduced motion, which
 * now also stops the confidence bars' width transition (`::-webkit-progress-value`); the wait still
 * covers layout and font settling, so the PNG is the same on every run.
 */
const SETTLE_MS = 1_000;
const capture = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForTimeout(SETTLE_MS);
  return page.screenshot({ animations: 'disabled', caret: 'hide' });
};

/** A caption wider than its box (a long word in some language) fails the run instead of shipping. */
const assertNoOverflow = async (page: Page, what: string) => {
  // Width only: tight display line-heights make descenders exceed the box height by design.
  const overflowing = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('h1, p, .tag, .badge, .brand')]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.textContent ?? ''),
  );
  expect(overflowing, `caption overflows its box in ${what}`).toEqual([]);
};

const launch = (locale: Locale) =>
  chromium.launchPersistentContext('', {
    channel: 'chromium',
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    viewport: STAGE,
    deviceScaleFactor: 2,
    locale: LOCALE_TAGS[locale],
    colorScheme: 'dark',
    reducedMotion: 'reduce',
    // Dates in the history are rendered in the browser's zone: fixed, so every machine agrees.
    timezoneId: 'Europe/Rome',
  });

const extensionIdOf = async (context: BrowserContext) => {
  let [worker] = context.serviceWorkers();
  worker ??= await context.waitForEvent('serviceworker');
  return new URL(worker.url()).host;
};

test.describe.configure({ mode: 'serial' });

for (const locale of wanted) {
  test(`store assets · ${locale}`, async () => {
    test.setTimeout(180_000);
    const copy = COPY[locale];
    const labels = overlayLabels[locale];
    const raw = {} as Record<ShotKey | 'tile' | 'dashboardAlt', Buffer>;

    const context = await launch(locale);
    try {
      const id = await extensionIdOf(context);
      const ext = await context.newPage();
      await ext.goto(`chrome-extension://${id}/popup.html`);

      // Seed: decks + six weeks of history (real import path), the matchup guide, preferences.
      const imported = await rpc<{ ok: boolean; matches: number }>(ext, 'backup:import', backupText());
      expect(imported).toMatchObject({ ok: true, matches: 44 });
      const guide = await rpc<{ ok: boolean }>(ext, 'guide:save', {
        deckId: ACTIVE_DECK.id,
        ...GUIDE,
        notes: copy.guideNotes,
      });
      expect(guide.ok).toBe(true);
      await setStorage(ext, {
        'deck.active.v1': ACTIVE_DECK.id,
        'ui.locale.v1': locale,
        'overlay.collapsed.v1': false,
      });

      // The tracked match: a synthetic game socket replayed through the real tap.
      let socket: WebSocketRoute | undefined;
      await context.routeWebSocket(/wss:\/\/c1\.endstep\.cc\/play\/.*\/ws/, (ws) => {
        socket = ws;
      });
      const game = await context.newPage();
      await game.route(`${ENDSTEP_ORIGIN}/game/**`, (route) =>
        route.fulfill({ status: 200, contentType: 'text/html', body: stageHtml(BOARDS.game1) }),
      );
      await game.goto(`${ENDSTEP_ORIGIN}/game/00000000-0000-4000-8000-0000000000aa`);
      await expect.poll(() => socket !== undefined).toBe(true);
      const ws = socket as WebSocketRoute;
      const overlay = game.getByRole('region', { name: labels.region });

      await send(ws, game1Frames());
      await expect(overlay.getByText('Tolarian Terror')).toBeVisible();
      await expect(overlay.getByText('Dimir Terror').first()).toBeVisible();
      await expect(
        overlay.getByRole('region', { name: labels.deckColumn }).getByText('Mountain'),
      ).toBeVisible();
      raw.overlay = await capture(game);
      // The tile shows the opponent column: legible at tile scale, and it is the hook.
      raw.tile = await overlay.getByRole('region', { name: labels.opponentColumn }).screenshot({
        animations: 'disabled',
      });

      // Dragged by its header to the top-left corner of the table, off the player's cards.
      const header = await overlay.locator('header').boundingBox();
      if (!header) throw new Error('overlay header not rendered');
      const grab = { x: header.x + header.width / 2, y: header.y + header.height / 2 };
      await game.mouse.move(grab.x, grab.y);
      await game.mouse.down();
      await game.mouse.move(grab.x - (header.x - 24), grab.y - (header.y - 24), { steps: 8 });
      await game.mouse.up();
      await expect(overlay.getByRole('button', { name: labels.resetPosition })).toBeVisible();
      raw.draws = await capture(game);
      await overlay.getByRole('button', { name: labels.resetPosition }).click();

      await send(ws, betweenGamesFrames());
      await redraw(game, BOARDS.between);
      await expect(overlay.getByText(copy.guideNotes)).toBeVisible();
      raw.sideboard = await capture(game);

      await redraw(game, BOARDS.end);
      await send(ws, restOfMatchFrames());
      await expect(overlay.getByText(labels.confirmTitle)).toBeVisible();
      raw.archetype = await capture(game);

      // Dashboard: only the seeded history (the live match is dated "now": not deterministic).
      const matches = await rpc<Array<{ id: string; startedAt: string }>>(ext, 'matches:list');
      for (const m of matches.filter((m) => m.startedAt > '2026-12-14')) await rpc(ext, 'match:delete', m.id);
      const dashboard = await context.newPage();
      await dashboard.setViewportSize(DASHBOARD);
      await setStorage(ext, { 'dashboard.theme.v1': 'dark' });
      await dashboard.goto(`chrome-extension://${id}/dashboard.html`);
      await expect(dashboard.locator('html')).toHaveAttribute('data-theme', 'dark');
      await expect(dashboard.getByRole('definition').first()).toHaveText('44');
      raw.dashboard = await capture(dashboard);
      // Live switch (no reload): the second half of the picture is the Endstep palette.
      await setStorage(ext, { 'dashboard.theme.v1': 'endstep' });
      await expect(dashboard.locator('html')).toHaveAttribute('data-theme', 'endstep');
      raw.dashboardAlt = await capture(dashboard);
    } finally {
      await context.close();
    }

    // Compose at device scale 1, then re-encode as 24-bit RGB PNG.
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: SHOT, deviceScaleFactor: 1 });
      const out = path.join(outRoot, locale);
      mkdirSync(out, { recursive: true });
      for (const key of Object.keys(FILES) as ShotKey[]) {
        await page.setContent(
          shotHtml({
            title: copy.shots[key].title,
            body: copy.shots[key].body,
            image: raw[key],
            ...(key === 'dashboard' ? { split: raw.dashboardAlt } : {}),
            lang: LOCALE_TAGS[locale],
          }),
          { waitUntil: 'load' },
        );
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await assertNoOverflow(page, `${locale}/${FILES[key]}`);
        writeFileSync(path.join(out, FILES[key]), toOpaqueRgbPng(await page.screenshot(), SHOT));
      }
      await page.setViewportSize(TILE);
      await page.setContent(tileHtml({ ...copy.tile, image: raw.tile, lang: LOCALE_TAGS[locale] }), {
        waitUntil: 'load',
      });
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await assertNoOverflow(page, `${locale}/promo-tile-440x280.png`);
      writeFileSync(path.join(out, 'promo-tile-440x280.png'), toOpaqueRgbPng(await page.screenshot(), TILE));
    } finally {
      await browser.close();
    }
  });
}
