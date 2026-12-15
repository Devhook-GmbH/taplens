import type { Page } from '@playwright/test';
import { ENDSTEP_ORIGIN } from '@taplens/shared/endstep';
import { expect, test } from './fixtures';

/** Minimal typing for the extension API available inside extension pages. */
type ChromeRuntime = {
  runtime: { sendMessage: (message: unknown, callback: (response: never) => void) => void };
};

/** Call the real background through the same wire format as @webext-core/messaging. */
const rpc = <T>(page: Page, type: string, data?: unknown) =>
  page.evaluate(
    ([t, d]) =>
      new Promise<{ res?: T; err?: { message: string } }>((resolve) =>
        (globalThis as unknown as { chrome: ChromeRuntime }).chrome.runtime.sendMessage(
          { id: 1, type: t, data: d, timestamp: Date.now() },
          resolve,
        ),
      ),
    [type, data] as const,
  );

const telemetryEvent = {
  schemaVersion: 1,
  isoWeek: '2026-W50',
  format: 'modern',
  playerArchetypeId: 'modern-burn',
  opponentArchetypeId: 'modern-amulet-titan',
  gameNumber: 2,
  onThePlay: true,
  sideIn: [],
  sideOut: [],
  result: 'win',
};

const openPopup = async (page: Page, extensionId: string) => {
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect(page.getByRole('switch')).toBeVisible();
};

test.describe('TapLens extension — unhappy paths', () => {
  test('corrupted IndexedDB rows are skipped, reported, and never break stats', async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage();
    await openPopup(page, extensionId);
    await expect(page.getByText(/No matches yet/)).toBeVisible(); // DB now exists

    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('taplens');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const tx = open.result.transaction('matches', 'readwrite');
            const store = tx.objectStore('matches');
            store.put({
              id: crypto.randomUUID(),
              startedAt: '2026-12-01T10:00:00.000Z',
              format: 'modern',
              games: [],
              result: 'win',
            });
            store.put({
              id: 'corrupt-1',
              startedAt: '2026-12-02T10:00:00.000Z',
              format: '💥',
              games: 'nope',
            });
            tx.oncomplete = () => {
              open.result.close();
              resolve();
            };
          };
        }),
    );

    await page.reload();
    await expect(page.getByText('100%')).toBeVisible(); // 1 valid win; the corrupt row is ignored
    await page.getByRole('button', { name: 'Report a bug' }).click();
    const snapshot = JSON.parse((await page.locator('pre').textContent()) ?? '{}');
    expect(snapshot.events.map((e: { code: string }) => e.code)).toContain('storage.corrupt-row');
  });

  test('outside a game (lobby): overlay stays idle, nothing is observed or logged as an error', async ({
    context,
    extensionId,
  }) => {
    const game = await context.newPage();
    await game.goto(`${ENDSTEP_ORIGIN}/`);
    await expect(game.getByText('Waiting for a match')).toBeVisible();

    const popup = await context.newPage();
    await openPopup(popup, extensionId);
    const { res } = await rpc<{ events: Array<{ code: string }> }>(popup, 'diagnostics:snapshot', {
      userAgent: 'x',
      isBrave: false,
    });
    const codes = res?.events.map((e) => e.code) ?? [];
    expect(codes).not.toContain('detector.contract-unmapped');
    expect(codes).not.toContain('detector.contract-broken');
  });

  test('the overlay survives a host page that re-renders its DOM aggressively', async ({ context }) => {
    const page = await context.newPage();
    await page.goto(`${ENDSTEP_ORIGIN}/`);
    await expect(page.getByRole('region', { name: 'TapLens' })).toBeVisible();
    await page.evaluate(async () => {
      const root = document.getElementById('root');
      for (let i = 0; i < 300; i++) {
        if (root) root.innerHTML = `<main><p>frame ${i}</p></main>`;
        await new Promise((r) => setTimeout(r, 0));
      }
    });
    await page.getByRole('button', { name: 'Collapse TapLens' }).click();
    await expect(page.getByRole('button', { name: 'Open TapLens' })).toBeVisible();
  });

  test('telemetry: off until opted in (no network call), network errors reported, never thrown', async ({
    context,
    extensionId,
  }) => {
    // The ingest endpoint is unreachable in tests (route abort + non-routable test URL).
    let ingestCalls = 0;
    await context.route('**/telemetry-ingest', (route) => {
      ingestCalls += 1;
      return route.abort('connectionrefused');
    });
    const page = await context.newPage();
    await openPopup(page, extensionId);

    // Fresh install: OFF, and nothing leaves the device.
    await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
    const before = await rpc(page, 'telemetry:send', [telemetryEvent]);
    expect(before.res).toEqual({ status: 'skipped', reason: 'no-consent' });
    expect(ingestCalls).toBe(0);

    await page.getByRole('switch').click();
    await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
    const online = await rpc(page, 'telemetry:send', [telemetryEvent]);
    expect(online.res).toEqual({ status: 'failed', reason: 'network' });

    const invalid = await rpc(page, 'telemetry:send', [{ ...telemetryEvent, username: 'mario' }]);
    expect(invalid.res).toEqual({ status: 'rejected', reason: 'invalid-event' });

    await page.getByRole('switch').click();
    await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
    const optedOut = await rpc(page, 'telemetry:send', [telemetryEvent]);
    expect(optedOut.res).toEqual({ status: 'skipped', reason: 'no-consent' });

    // The preference survives closing and reopening the popup.
    await page.reload();
    await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'false');

    const { res } = await rpc<{ events: Array<{ code: string }> }>(page, 'diagnostics:snapshot', {
      userAgent: 'x',
      isBrave: false,
    });
    expect(res?.events.map((e) => e.code)).toContain('telemetry.send-failed');
  });

  test('saving an invalid match is rejected by the background with a clear error', async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage();
    await openPopup(page, extensionId);
    const { err } = await rpc(page, 'match:save', { id: 'not-a-uuid', format: 'modern' });
    expect(err?.message).toBeTruthy();
    await page.reload();
    await expect(page.getByText(/No matches yet/)).toBeVisible();
  });

  test('an extension update under an open game tab retires the overlay quietly (no crash, no retry)', async ({
    context,
  }) => {
    const page = await context.newPage();
    const failures: string[] = [];
    page.on('pageerror', (error) => failures.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') failures.push(message.text());
    });
    await page.goto(`${ENDSTEP_ORIGIN}/`);
    await expect(page.getByRole('region', { name: 'TapLens' })).toBeVisible();

    // What an auto-update, a reload in chrome://extensions or disabling does: the runtime dies, and
    // Chrome leaves this tab's content script running against it (orphaned).
    let [worker] = context.serviceWorkers();
    worker ??= await context.waitForEvent('serviceworker');
    await worker
      .evaluate(() =>
        (globalThis as unknown as { chrome: { runtime: { reload(): void } } }).chrome.runtime.reload(),
      )
      .catch(() => undefined); // the worker dies while answering

    // Interacting with the orphan must not throw either (storage writes into a dead context).
    await page
      .getByRole('button', { name: 'Collapse TapLens' })
      .click({ timeout: 1_000 })
      .catch(() => undefined); // already retired: nothing to click
    await expect(page.locator('taplens-overlay')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByRole('heading', { name: 'Lobby fixture' })).toBeVisible(); // page untouched
    await page.waitForTimeout(4_000); // longer than the error boundary's retry delay
    expect(failures.filter((text) => /context invalidated|TapLens/i.test(text))).toEqual([]);
  });
});
