import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import { ENDSTEP_ORIGIN } from '@taplens/shared/endstep';
import { expect, test } from './fixtures';

const here = path.dirname(fileURLToPath(import.meta.url));
const gameHtml = readFileSync(path.join(here, '../src/lib/detection/fixtures/endstep-game.html'), 'utf8');
const { frames } = JSON.parse(
  readFileSync(path.join(here, '../../../packages/shared/src/endstep/fixtures/game-stream-bo3.json'), 'utf8'),
) as { frames: Array<{ type: string; payload?: Record<string, unknown> }> };

/** Own-looking cards for seat 0: enough evidence (≥ 5) for the background to catalogue a deck. */
const BURN = ['Goblin Guide', 'Lava Spike', 'Rift Bolt', 'Lightning Bolt', 'Mountain'];
const hidden = { name: 'Hidden card', faceDown: true };

/**
 * The recorded Bo3 with hands added to every full state. `seat0`: 'named' = seat 0's hand sent in
 * full (what the player themself receives — and what a client might leak to a spectator from one
 * player's perspective); 'hidden' = only placeholders, like every other hand.
 */
const withHands = (seat0: 'named' | 'hidden') =>
  frames.map((frame) => {
    if ((frame.type !== 'GAME_STATE' && frame.type !== 'GAME_OVER') || !Array.isArray(frame.payload?.players))
      return frame;
    let id = 100;
    const players = (frame.payload.players as Array<{ id: string; handSize: number }>).map((p) => ({
      ...p,
      hand: Array.from({ length: p.handSize }, (_, i) =>
        p.id === '0' && seat0 === 'named' ? { id: id++, name: BURN[i % BURN.length], ownerId: '0' } : hidden,
      ),
    }));
    return { ...frame, payload: { ...frame.payload, players } };
  });

const gamePage = (spectate: boolean) =>
  `<!doctype html><html><head><title>Game</title></head><body><div id="root">${gameHtml.replace(
    'data-spectate="false"',
    `data-spectate="${spectate}"`,
  )}</div>
<script>
  setTimeout(() => {
    const game = new WebSocket('wss://c1.endstep.cc/play/forge-b-m-1/ws');
    game.addEventListener('message', () => { window.__framesSeenByPage = (window.__framesSeenByPage || 0) + 1; });
    // The page acts like a player (ADR-0060): even so, a stream that gives a spectator away is never saved.
    if (!${spectate}) game.addEventListener('open', () => game.send('{"type":"GAME_ACTION","payload":{"type":"KEEP_HAND"}}'));
  }, 300);
</script></body></html>`;

/** Calls the real background through the @webext-core/messaging wire format. */
const rpc = async <T>(page: Page, type: string, data?: unknown): Promise<T | undefined> =>
  (
    await page.evaluate(
      ([t, d]) =>
        new Promise<{ res?: T }>((resolve) =>
          (
            globalThis as unknown as {
              chrome: { runtime: { sendMessage: (m: unknown, cb: (r: { res?: T }) => void) => void } };
            }
          ).chrome.runtime.sendMessage({ id: 1, type: t, data: d, timestamp: Date.now() }, resolve),
        ),
      [type, data] as const,
    )
  ).res;

/** Every request that would carry telemetry or account-sync data out of the browser. */
const watchOutbound = async (context: BrowserContext) => {
  const outbound: string[] = [];
  for (const pattern of ['**/telemetry-ingest', '**/rest/v1/**', '**/auth/v1/**', '**/functions/v1/**'])
    await context.route(pattern, async (route) => {
      outbound.push(route.request().url());
      await route.fulfill({ status: 202, contentType: 'application/json', body: '{}' });
    });
  return outbound;
};

/** Replays the stream, holding it right before the first game ends until `release` is called. */
const playHeld = async (context: BrowserContext, stream: unknown[], spectate: boolean, n: number) => {
  const firstOutcome = stream.findIndex(
    (f) => (f as { payload?: { type?: string } }).payload?.type === 'GAME_OUTCOME',
  );
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await context.routeWebSocket(/wss:\/\/c1\.endstep\.cc\/play\/.*\/ws/, async (ws) => {
    for (const [i, frame] of stream.entries()) {
      if (i === firstOutcome) await held;
      ws.send(JSON.stringify(frame));
      await new Promise((r) => setTimeout(r, 5));
    }
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
  page.on('pageerror', (err) => errors.push(err.message));
  await page.route(`${ENDSTEP_ORIGIN}/game/**`, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: gamePage(spectate) }),
  );
  await page.goto(`${ENDSTEP_ORIGIN}/game/00000000-0000-4000-8000-0000000000${n}`);
  const finish = async () => {
    release();
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __framesSeenByPage?: number }).__framesSeenByPage ?? 0),
      )
      .toBe(stream.length);
  };
  return { page, errors, finish };
};

const optInToTelemetry = async (popup: Page) => {
  await popup.getByRole('switch').click();
  await expect(popup.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
};

test.describe('spectator mode: a watched match never reaches history, decks, telemetry or sync', () => {
  for (const { signal, spectate, seat0, n } of [
    // The page says so; the stream even carries seat 0's hand by name (worst case).
    { signal: 'the page’s spectator flag', spectate: true, seat0: 'named', n: 31 },
    // Only the stream: every hand hidden, while the page still shows an "own" board on seat 0.
    { signal: 'the stream alone (every hand hidden)', spectate: false, seat0: 'hidden', n: 32 },
  ] as const)
    test(`a spectated Bo3, detected from ${signal}: 0 matches, 0 decks, 0 telemetry/sync`, async ({
      context,
      extensionId,
    }) => {
      const outbound = await watchOutbound(context);
      const popup = await context.newPage();
      await popup.goto(`chrome-extension://${extensionId}/popup.html`);
      await optInToTelemetry(popup); // consent given: still nothing may leave

      const stream = withHands(seat0);
      const { page, errors, finish } = await playHeld(context, stream, spectate, n);

      // Game 1 on screen: the notice, both players' public cards, no own panel, no odds.
      const overlay = page.getByRole('region', { name: 'TapLens' });
      await expect(overlay.getByText('Spectator mode — match won’t be recorded')).toBeVisible({
        timeout: 10_000,
      });
      await expect(overlay.getByRole('region', { name: 'Player 2' })).toContainText('Goblin Guide');
      await expect(overlay.getByRole('region', { name: 'Player 1' })).toBeVisible();
      await expect(overlay.getByRole('region', { name: 'My deck' })).toHaveCount(0);
      await expect(overlay.getByText('Next draw')).toHaveCount(0);
      const { violations } = await new AxeBuilder({ page })
        .include('taplens-overlay')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(violations.map((v) => v.id)).toEqual([]);

      // Both games end, the match is over, then the page unloads.
      await finish();
      await expect(overlay.getByRole('region', { name: 'Player 2' })).toHaveCount(0); // cards dropped
      await expect(overlay.getByRole('region', { name: /Who was your opponent/ })).toHaveCount(0);
      await page.goto('about:blank');
      await page.close();
      await popup.waitForTimeout(1_000); // give a (wrong) save every chance to land

      expect(await rpc<unknown[]>(popup, 'matches:list')).toEqual([]);
      expect(await rpc<{ matches: number }>(popup, 'stats:summary')).toMatchObject({ matches: 0 });
      expect(await rpc<unknown[]>(popup, 'deck:list')).toEqual([]);
      expect(outbound).toEqual([]);
      expect(errors).toEqual([]);
    });

  test('control: the same stream, played (seat 0 is the viewer), is saved with a catalogued deck', async ({
    context,
    extensionId,
  }) => {
    const outbound = await watchOutbound(context);
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await optInToTelemetry(popup);

    const { page, finish } = await playHeld(context, withHands('named'), false, 33);
    const overlay = page.getByRole('region', { name: 'TapLens' });
    await expect(overlay.getByRole('region', { name: 'My deck' })).toBeVisible({ timeout: 10_000 });
    await expect(overlay.getByText(/Spectator mode/)).toHaveCount(0);
    await finish();

    await expect.poll(async () => (await rpc<unknown[]>(popup, 'matches:list'))?.length).toBe(1);
    await expect.poll(async () => (await rpc<unknown[]>(popup, 'deck:list'))?.length).toBe(1);
    // Telemetry needs the archetype confirmation, which this test does not give.
    expect(outbound).toEqual([]);
  });
});
