import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { ENDSTEP_ORIGIN } from '@taplens/shared/endstep';
import { expect, pick, test } from './fixtures';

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
    // The player keeps their hand: this tab plays the match (ADR-0060). ?watch = a tab that only shows it.
    if (!location.search.includes('watch')) game.addEventListener('open', () => game.send('{"type":"GAME_ACTION","payload":{"type":"KEEP_HAND"}}'));
  }, 300);
</script></body></html>`;

/** Calls the real background through the @webext-core/messaging wire format. */
const rpc = <T>(page: Page, type: string, data?: unknown) =>
  page.evaluate(
    ([t, d]) =>
      new Promise<{ res?: T }>((resolve) =>
        (
          globalThis as unknown as {
            chrome: { runtime: { sendMessage: (m: unknown, cb: (r: { res?: T }) => void) => void } };
          }
        ).chrome.runtime.sendMessage({ id: 1, type: t, data: d, timestamp: Date.now() }, resolve),
      ),
    [type, data] as const,
  );

const replayRecordedGame = async (context: import('@playwright/test').BrowserContext) => {
  await context.routeWebSocket(/wss:\/\/endstep\.cc\/ws/, () => undefined);
  await context.routeWebSocket(/wss:\/\/c1\.endstep\.cc\/play\/.*\/ws/, async (ws) => {
    for (const frame of frames) {
      ws.send(JSON.stringify(frame));
      await new Promise((r) => setTimeout(r, 5));
    }
  });
  const page = await context.newPage();
  await page.route(`${ENDSTEP_ORIGIN}/game/**`, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: gamePage }),
  );
  await page.goto(`${ENDSTEP_ORIGIN}/game/00000000-0000-4000-8000-000000000002`);
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __framesSeenByPage?: number }).__framesSeenByPage ?? 0),
    )
    .toBe(frames.length);
  return page;
};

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

  test('Step 2: a deck imported in the popup is linked to the next tracked match', async ({
    context,
    extensionId,
  }) => {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await popup.getByRole('button', { name: 'Import from text' }).click();
    const dialog = popup.getByRole('dialog', { name: 'Import from text' });
    await dialog.getByLabel('Name').fill('Mono Red');
    await pick(dialog, 'Format', 'Pauper');
    await dialog.getByLabel('Decklist').fill('20 Mountain\n4 Goblin Guide\n4 Lightning Bolt\n\n2 Pyroblast');
    await dialog.getByRole('button', { name: 'Save deck' }).click();
    await expect(popup.getByRole('status')).toHaveText('Deck saved and selected.');
    await expect(popup.getByText('Pauper · 28 cards')).toBeVisible();

    await replayRecordedGame(context);

    await expect
      .poll(
        async () =>
          (await rpc<{ matches: number; byDeck: Array<{ played: number }> }>(popup, 'stats:summary')).res,
      )
      .toMatchObject({ matches: 1, byDeck: [{ played: 1 }] });
    const decks = (await rpc<Array<{ id: string; name: string }>>(popup, 'deck:list')).res ?? [];
    const summary = (await rpc<{ byDeck: Array<{ deckId: string }> }>(popup, 'stats:summary')).res;
    expect(summary?.byDeck[0]?.deckId).toBe(decks[0]?.id);
  });

  test('Step 3: the dashboard opens from the popup, lists the match, is accessible, deletes after confirming', async ({
    context,
    extensionId,
  }) => {
    const axe = async (page: Page) => {
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target.join(' ')) }))).toEqual(
        [],
      );
    };
    // Empty dashboard first.
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    const [empty] = await Promise.all([
      context.waitForEvent('page'),
      popup.getByRole('button', { name: 'Open dashboard' }).click(),
    ]);
    await expect(empty).toHaveURL(/dashboard\.html$/);
    await expect(empty.getByText(/No matches yet/)).toBeVisible();
    await axe(empty);

    await replayRecordedGame(context);
    const dashboard = await context.newPage();
    await dashboard.goto(`chrome-extension://${extensionId}/dashboard.html`);
    await expect(dashboard.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
    await expect(dashboard.getByRole('definition').first()).toHaveText('1');
    // The client sent no format: it is inferred from the cards seen (legality + archetype, ADR-0019).
    await expect(dashboard.getByLabel(/Modern: 0% win rate over 1 match,/)).toBeVisible();
    await axe(dashboard);

    // Keyboard: a bar is focusable and shows its record; details open; the delete dialog is modal.
    await dashboard.getByLabel(/Modern: 0% win rate over 1 match,/).focus();
    await expect(dashboard.getByRole('tooltip').first()).toBeVisible();
    await dashboard
      .getByRole('navigation', { name: 'Dashboard sections' })
      .getByRole('link', { name: 'Matches' })
      .click();
    await expect(dashboard).toHaveURL(/#matches$/);
    await expect(dashboard.getByRole('heading', { name: 'History' })).toBeVisible();
    await dashboard.getByRole('button', { name: 'Details' }).click();
    await expect(dashboard.getByText(/Goblin Guide/)).toBeVisible();
    await expect(dashboard.getByText(/Detected from (card legality|the archetype)/)).toBeVisible();
    await dashboard.getByRole('button', { name: 'Delete' }).click();
    const dialog = dashboard.getByRole('dialog', { name: 'Delete this match?' });
    await expect(dialog).toBeVisible();
    await axe(dashboard);
    await dashboard.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await dashboard.getByRole('button', { name: 'Delete' }).click();
    await dialog.getByRole('button', { name: 'Delete match' }).click();
    await expect(dashboard.getByText(/No matches yet/)).toBeVisible();
  });

  test('Step 4: a sideboard guide made in the dashboard appears in the overlay from game 2, and exports as PDF', async ({
    context,
    extensionId,
  }) => {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await popup.getByRole('button', { name: 'Import from text' }).click();
    const importDialog = popup.getByRole('dialog', { name: 'Import from text' });
    await importDialog.getByLabel('Name').fill('Mono Red');
    await pick(importDialog, 'Format', 'Modern');
    await importDialog.getByLabel('Decklist').fill('20 Mountain\n4 Lava Spike\n\n3 Kor Firewalker');
    await importDialog.getByRole('button', { name: 'Save deck' }).click();
    await expect(popup.getByRole('status')).toHaveText('Deck saved and selected.');

    const dashboard = await context.newPage();
    await dashboard.goto(`chrome-extension://${extensionId}/dashboard.html#sideboard`);
    const guides = dashboard.getByRole('region', { name: 'Sideboard guides' });
    await pick(guides, 'Opponent archetype', 'Burn');
    // Picked on the deck's own cards (ADR-0036): two in from the sideboard, two out of the main deck.
    for (const [side, card] of [
      ['In — from your sideboard', 'Kor Firewalker'],
      ['Out — from your main deck', 'Lava Spike'],
    ] as const)
      for (let i = 0; i < 2; i++)
        await guides
          .getByRole('group', { name: side })
          .getByRole('button', { name: `Add one ${card}` })
          .click();
    await expect(guides.getByText('Balanced')).toBeVisible();
    await guides.getByRole('button', { name: 'Save guide' }).click();
    await expect(guides.getByRole('status')).toHaveText('Guide saved.');
    const { violations } = await new AxeBuilder({ page: dashboard })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    const [download] = await Promise.all([
      dashboard.waitForEvent('download'),
      guides.getByRole('button', { name: /Download PDF/ }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('mono-red.pdf');
    const path = await download.path();
    expect(readFileSync(path).subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');

    // Replay the Bo3 but hold the last game open: game 2 is on screen with Burn estimated.
    const lastOutcome = frames.findLastIndex(
      (f) => (f as { payload?: { type?: string } }).payload?.type === 'GAME_OUTCOME',
    );
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await context.routeWebSocket(/wss:\/\/endstep\.cc\/ws/, () => undefined);
    await context.routeWebSocket(/wss:\/\/c1\.endstep\.cc\/play\/.*\/ws/, async (ws) => {
      for (const [i, frame] of frames.entries()) {
        if (i === lastOutcome) await held;
        ws.send(JSON.stringify(frame));
        await new Promise((r) => setTimeout(r, 5));
      }
    });
    const game = await context.newPage();
    await game.route(`${ENDSTEP_ORIGIN}/game/**`, (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: gamePage }),
    );
    await game.goto(`${ENDSTEP_ORIGIN}/game/00000000-0000-4000-8000-000000000004`);
    const plan = game.getByRole('region', { name: 'Sideboard plan vs Burn' });
    await expect(plan).toBeVisible({ timeout: 10_000 });
    await expect(plan).toContainText('+2Kor Firewalker');
    await expect(plan).toContainText('−2Lava Spike');
    // The in-game overlay: two columns, the plan drawer folds, the archetype can be set by hand.
    const overlay = game.getByRole('region', { name: 'TapLens' });
    await expect(overlay.getByRole('region', { name: 'My deck' })).toContainText('Mono Red');
    await expect(overlay.getByRole('region', { name: 'Opponent' })).toContainText('Burn');
    const drawer = overlay.getByRole('button', { name: 'Sideboard plan vs Burn' });
    await drawer.click();
    await expect(drawer).toHaveAttribute('aria-expanded', 'false');
    await expect(plan).toBeHidden();
    await drawer.click();
    await expect(plan).toBeVisible();
    const { violations: overlayViolations } = await new AxeBuilder({ page: game })
      .include('taplens-overlay')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(overlayViolations.map((v) => v.id)).toEqual([]);
    release();
    await expect(plan).toBeHidden({ timeout: 10_000 }); // match over: back to idle
  });

  for (const optIn of [true, false]) {
    test(`Step 5: post-match archetype confirmation feeds the charts; telemetry ${optIn ? 'sent only after opt-in' : 'never sent without opt-in'}`, async ({
      context,
      extensionId,
    }) => {
      const ingested: unknown[] = [];
      await context.route('**/telemetry-ingest', async (route) => {
        ingested.push(route.request().postDataJSON());
        await route.fulfill({ status: 202, contentType: 'application/json', body: '{}' });
      });
      const popup = await context.newPage();
      await popup.goto(`chrome-extension://${extensionId}/popup.html`);
      if (optIn) {
        await popup.getByRole('switch').click();
        await expect(popup.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
      }
      await popup.getByRole('button', { name: 'Import from text' }).click();
      const dialog = popup.getByRole('dialog', { name: 'Import from text' });
      await dialog.getByLabel('Name').fill('Burn');
      await pick(dialog, 'Format', 'Modern');
      await pick(dialog, 'Deck archetype (optional)', 'Burn');
      await dialog.getByLabel('Decklist').fill('20 Mountain\n4 Lava Spike\n4 Goblin Guide');
      await dialog.getByRole('button', { name: 'Save deck' }).click();
      await expect(popup.getByRole('status')).toHaveText('Deck saved and selected.');

      const game = await replayRecordedGame(context);
      const question = game.getByRole('region', { name: 'Who was your opponent?' });
      await expect(question).toBeVisible({ timeout: 10_000 });
      await question.getByRole('button', { name: /^Burn/ }).click();
      await expect(question).toBeHidden();

      const dashboard = await context.newPage();
      await dashboard.goto(`chrome-extension://${extensionId}/dashboard.html`);
      await expect(dashboard.getByLabel(/^Burn: 0% win rate over 1 match,/).last()).toBeVisible();

      if (optIn) {
        await expect.poll(() => ingested.length).toBe(1);
        expect(ingested[0]).toEqual([
          expect.objectContaining({
            schemaVersion: 1,
            format: 'modern',
            playerArchetypeId: 'modern-burn',
            opponentArchetypeId: 'modern-burn',
            gameNumber: 2,
            onThePlay: true,
            sideIn: [],
            sideOut: [],
            result: 'loss',
          }),
        ]);
        expect(JSON.stringify(ingested)).not.toMatch(/00000000|Goblin Guide|Mountain|guest|T\d\d:/);
      } else {
        await dashboard.waitForTimeout(1_000);
        expect(ingested).toEqual([]);
      }
    });
  }

  const titles = {
    Skip: 'skipped, the match keeps the top estimate',
    Other: '"Other" files an off-meta deck apart',
    Name: 'a name the player types files the deck under it, on the device only (ADR-0045)',
  } as const;
  for (const answer of ['Skip', 'Other', 'Name'] as const) {
    test(`post-match question (ADR-0033): opens a collapsed overlay; ${titles[answer]}`, async ({
      context,
      extensionId,
    }) => {
      const ingested: unknown[] = [];
      await context.route('**/telemetry-ingest', async (route) => {
        ingested.push(route.request().postDataJSON());
        await route.fulfill({ status: 202, contentType: 'application/json', body: '{}' });
      });
      const popup = await context.newPage();
      await popup.goto(`chrome-extension://${extensionId}/popup.html`);
      await popup.getByRole('switch').click(); // opted in: still nothing may be sent below
      await expect(popup.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
      // The player collapsed the overlay to its icon.
      await popup.evaluate(() =>
        (
          globalThis as unknown as { chrome: { storage: { local: { set: (v: object) => Promise<void> } } } }
        ).chrome.storage.local.set({ 'overlay.collapsed.v1': true }),
      );

      const game = await replayRecordedGame(context);
      const overlay = game.getByRole('region', { name: 'TapLens' });
      const question = overlay.getByRole('region', { name: 'Who was your opponent?' });
      // The match is over: the overlay opened by itself to ask.
      await expect(question).toBeVisible({ timeout: 10_000 });
      const choices = question.getByRole('button');
      await expect(choices.first()).toContainText('Burn');
      await expect(choices.nth(-3)).toContainText('Other');
      await expect(choices.nth(-2)).toHaveText('Save'); // names the deck typed beside it (ADR-0045)
      await expect(choices.last()).toHaveText('Skip');

      if (answer === 'Name') {
        await question.getByRole('textbox', { name: 'Or name this deck' }).fill('Jund Burn Tribal');
        await question.getByRole('button', { name: 'Save' }).click();
      } else await question.getByRole('button', { name: answer === 'Skip' ? 'Skip' : /^Other/ }).click();
      await expect(question).toBeHidden();
      if (answer === 'Skip') await expect(overlay.getByRole('status')).toHaveCount(0);
      // Saved for real (the background answered): said so in the still-open overlay (ADR-0035).
      else
        await expect(overlay.getByRole('status')).toHaveText(
          answer === 'Name' ? 'Saved: Jund Burn Tribal' : 'Saved: Other',
        );
      // Then it folds back to the icon the player left it as.
      await expect(game.getByRole('button', { name: 'Open TapLens' })).toBeVisible();

      const expected =
        answer === 'Skip'
          ? 'modern-burn'
          : answer === 'Other'
            ? 'other'
            : expect.stringMatching(/^custom:modern:[a-z0-9]+$/);
      await expect
        .poll(async () => (await rpc<Array<{ opponentArchetypeId?: string }>>(popup, 'matches:list')).res)
        .toEqual([expect.objectContaining({ opponentArchetypeId: expected })]);
      const dashboard = await context.newPage();
      await dashboard.goto(`chrome-extension://${extensionId}/dashboard.html`);
      await expect(
        dashboard
          .getByLabel(
            {
              Skip: /^Burn: 0% win rate over 1 match,/,
              Other: /^Other \(off-meta\): 0% win rate/,
              Name: /^Jund Burn Tribal: 0% win rate/,
            }[answer],
          )
          .last(),
      ).toBeVisible();
      if (answer === 'Name') {
        // Kept for next time on this device, by an id that carries none of the text.
        const named = await rpc<Array<{ id: string; name: string }>>(popup, 'archetypes:custom');
        expect(named.res).toEqual([expect.objectContaining({ name: 'Jund Burn Tribal', format: 'modern' })]);
        expect(named.res?.[0]?.id).not.toMatch(/jund|burn|tribal/i);
        // Managed in the Sideboard view's "Opponent decks" tab (ADR-0055): renamed in place, then
        // deleted, its match going to "Other".
        await dashboard.goto(`chrome-extension://${extensionId}/dashboard.html#sideboard`);
        await dashboard.getByRole('tab', { name: 'Opponent decks' }).click();
        const names = dashboard.getByRole('region', { name: 'Opponent deck names' });
        await expect(names.getByRole('list', { name: 'Modern' })).toContainText('Jund Burn Tribal1 match');
        await names.getByRole('button', { name: 'Rename: Jund Burn Tribal' }).click();
        await names.getByRole('textbox', { name: 'Deck name' }).fill('Jund Burn');
        await names.getByRole('button', { name: 'Save' }).click();
        await expect(names.getByRole('button', { name: 'Rename: Jund Burn' })).toBeFocused();
        expect((await rpc<Array<{ name: string }>>(popup, 'archetypes:custom')).res).toEqual([
          expect.objectContaining({ id: named.res?.[0]?.id, name: 'Jund Burn' }),
        ]);
        await names.getByRole('button', { name: 'Delete: Jund Burn' }).click();
        await names
          .getByRole('group', { name: 'Delete: Jund Burn' })
          .getByRole('button', { name: 'Delete' })
          .click();
        await expect(names).toContainText('None yet');
        expect((await rpc<unknown[]>(popup, 'archetypes:custom')).res).toEqual([]);
        await expect
          .poll(async () => (await rpc<Array<{ opponentArchetypeId?: string }>>(popup, 'matches:list')).res)
          .toEqual([expect.objectContaining({ opponentArchetypeId: 'other' })]);
      }
      // Only a real answer naming a known archetype feeds the community data (opted in above).
      await dashboard.waitForTimeout(1_000);
      expect(ingested).toEqual([]);
    });
  }

  /*
   * ADR-0060: one match, one record. The client sends each match to every open tab of the account,
   * and a page may go (reload, closed tab) while the match goes on.
   */
  type Saved = Array<{ id: string; games: Array<{ number: number; result?: string }> }>;
  const savedMatches = async (popup: Page) => (await rpc<Saved>(popup, 'matches:list')).res ?? [];
  const openGame = async (context: import('@playwright/test').BrowserContext, url: string, sent: number) => {
    const page = await context.newPage();
    await page.route(`${ENDSTEP_ORIGIN}/game/**`, (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: gamePage }),
    );
    await page.goto(url);
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __framesSeenByPage?: number }).__framesSeenByPage ?? 0),
      )
      .toBe(sent);
    return page;
  };
  /** The recorded Bo3 in two parts: up to game 1's end, then from game 2's first state. */
  const gameTwoState = frames.findIndex(
    (f, i) =>
      i > 0 &&
      (f as { type?: string; payload?: { matchScore?: { gameNumber?: number } } }).type === 'GAME_STATE' &&
      (f as { payload?: { matchScore?: { gameNumber?: number } } }).payload?.matchScore?.gameNumber === 2,
  );
  const splitStream = async (context: import('@playwright/test').BrowserContext) => {
    let connections = 0;
    await context.routeWebSocket(/wss:\/\/endstep\.cc\/ws/, () => undefined);
    await context.routeWebSocket(/wss:\/\/c1\.endstep\.cc\/play\/.*\/ws/, async (ws) => {
      const part = connections++ === 0 ? frames.slice(0, gameTwoState) : frames.slice(gameTwoState);
      for (const frame of part) {
        ws.send(JSON.stringify(frame));
        await new Promise((r) => setTimeout(r, 5));
      }
    });
  };

  test('the same match open in two tabs is saved once, by the tab that plays it', async ({
    context,
    extensionId,
  }) => {
    await context.routeWebSocket(/wss:\/\/endstep\.cc\/ws/, () => undefined);
    await context.routeWebSocket(/wss:\/\/c1\.endstep\.cc\/play\/.*\/ws/, async (ws) => {
      for (const frame of frames) {
        ws.send(JSON.stringify(frame));
        await new Promise((r) => setTimeout(r, 5));
      }
    });
    // Regression: both tabs saved the match (the client shows it in every open tab).
    await openGame(
      context,
      `${ENDSTEP_ORIGIN}/game/00000000-0000-4000-8000-000000000005?watch`,
      frames.length,
    );
    await openGame(context, `${ENDSTEP_ORIGIN}/game/00000000-0000-4000-8000-000000000005`, frames.length);
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect.poll(() => savedMatches(popup).then((m) => m.length), { timeout: 10_000 }).toBe(1);
    await popup.waitForTimeout(1_500); // the watching tab had every chance to save its copy
    expect(await savedMatches(popup)).toHaveLength(1);
  });

  test('a page reloaded between games keeps game 1: one match, both games', async ({
    context,
    extensionId,
  }) => {
    await splitStream(context);
    const url = `${ENDSTEP_ORIGIN}/game/00000000-0000-4000-8000-000000000007`;
    const page = await openGame(context, url, gameTwoState);
    await page.waitForTimeout(2_000); // the draft of the match in progress is written (DRAFT_EVERY_MS)
    // Same tab, page loaded again; no action of the player after it (?watch): the draft says who plays.
    await page.goto(`${url}?watch`);
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __framesSeenByPage?: number }).__framesSeenByPage ?? 0),
      )
      .toBe(frames.length - gameTwoState);
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect.poll(() => savedMatches(popup).then((m) => m.length), { timeout: 10_000 }).toBe(1);
    const [match] = await savedMatches(popup);
    expect(match?.games.map((g) => [g.number, g.result])).toEqual([
      [1, 'loss'],
      [2, 'loss'],
    ]);
  });

  test('a tab closed mid-match: a new tab continues it, saved once with both games', async ({
    context,
    extensionId,
  }) => {
    await splitStream(context);
    const url = `${ENDSTEP_ORIGIN}/game/00000000-0000-4000-8000-000000000008`;
    const first = await openGame(context, url, gameTwoState);
    await first.waitForTimeout(2_000);
    await first.close();
    await new Promise((r) => setTimeout(r, 500)); // the background hears the tab is gone
    await openGame(context, url, frames.length - gameTwoState);
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect.poll(() => savedMatches(popup).then((m) => m.length), { timeout: 10_000 }).toBe(1);
    const [match] = await savedMatches(popup);
    expect(match?.games.map((g) => g.number)).toEqual([1, 2]);
  });
});
