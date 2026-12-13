import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENDSTEP_ORIGIN } from '@taplens/shared/endstep';
import { expect, test } from './fixtures';

const here = path.dirname(fileURLToPath(import.meta.url));
const gameHtml = readFileSync(path.join(here, '../src/lib/detection/fixtures/endstep-game.html'), 'utf8');
const { frames } = JSON.parse(
  readFileSync(path.join(here, '../../../packages/shared/src/endstep/fixtures/game-stream-bo3.json'), 'utf8'),
) as { frames: unknown[] };

/**
 * The real extension on a local stand-in of the game page: the anonymised game-screen skeleton, a
 * game socket replaying the recorded Bo3 (routeWebSocket, nothing reaches endstep.cc) and an
 * auth-style socket carrying credentials and game-shaped frames that must be ignored.
 */
const gamePage = `<!doctype html><html><head><title>Game</title></head><body><div id="root">${gameHtml}</div>
<script>
  const auth = new WebSocket('wss://endstep.cc/ws?mv=1&cap=reauth');
  auth.addEventListener('message', () => {});
  setTimeout(() => {
    const game = new WebSocket('wss://c1.endstep.cc/play/forge-b-m-1/ws');
    game.addEventListener('message', (e) => { window.__framesSeenByPage = (window.__framesSeenByPage || 0) + 1; });
  }, 300);
</script></body></html>`;

test.describe('match tracking on the game client (ADR-0015)', () => {
  test('a recorded Bo3 is tracked passively and saved to local history', async ({ context, extensionId }) => {
    await context.routeWebSocket(/wss:\/\/endstep\.cc\/ws/, (ws) => {
      ws.send(JSON.stringify({ type: 'REAUTH_OK', payload: { cellCredential: { bearer: 'fake-bearer' } } }));
      // Game-shaped frames on a non-game socket: must never be read.
      ws.send(
        JSON.stringify({
          type: 'GAME_EVENT',
          protocolVersion: 1,
          payload: { type: 'GAME_STARTED', playerIndex: '0' },
        }),
      );
    });
    await context.routeWebSocket(/wss:\/\/c1\.endstep\.cc\/play\/.*\/ws/, async (ws) => {
      for (const frame of frames) {
        ws.send(JSON.stringify(frame));
        await new Promise((r) => setTimeout(r, 5));
      }
    });

    const page = await context.newPage();
    const errors: string[] = [];
    page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
    page.on('pageerror', (err) => errors.push(err.message));
    await page.route(`${ENDSTEP_ORIGIN}/game/**`, (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: gamePage }),
    );
    await page.goto(`${ENDSTEP_ORIGIN}/game/00000000-0000-4000-8000-000000000000`);

    // The page itself still receives every frame, untouched.
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __framesSeenByPage?: number }).__framesSeenByPage ?? 0),
      )
      .toBe(frames.length);

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    // 1 match played, lost 0–2: the stats tiles show it.
    await expect(popup.getByText('No matches yet')).toHaveCount(0, { timeout: 10_000 });
    await expect(popup.getByRole('definition').first()).toHaveText('1');
    expect(errors).toEqual([]);
  });

  test('an unsupported protocol version disables tracking silently', async ({ context, extensionId }) => {
    await context.routeWebSocket(/wss:\/\/c1\.endstep\.cc\/play\/.*\/ws/, async (ws) => {
      for (const frame of frames) {
        ws.send(JSON.stringify({ ...(frame as object), protocolVersion: 2 }));
        await new Promise((r) => setTimeout(r, 2));
      }
    });
    await context.routeWebSocket(/wss:\/\/endstep\.cc\/ws/, () => undefined);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
    await page.route(`${ENDSTEP_ORIGIN}/game/**`, (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: gamePage }),
    );
    await page.goto(`${ENDSTEP_ORIGIN}/game/00000000-0000-4000-8000-000000000001`);
    await page.waitForTimeout(1_500);

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(popup.getByText(/No matches yet/)).toBeVisible();
    expect(errors).toEqual([]);
  });
});
