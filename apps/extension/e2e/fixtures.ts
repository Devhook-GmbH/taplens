import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type BrowserContext, test as base, chromium, type Locator, type Page } from '@playwright/test';
import { ENDSTEP_ORIGIN } from '@taplens/shared/endstep';

const here = path.dirname(fileURLToPath(import.meta.url));
const extensionPath = path.resolve(here, '../.output/chrome-mv3');
const fixtureHtml = readFileSync(path.join(here, 'fixtures/endstep-lobby.html'), 'utf8');

/**
 * Loads the built extension into Chromium and serves a local fixture for the game client origin,
 * so E2E never depends on (or hits) the real third-party site.
 */
export const test = base.extend<{ context: BrowserContext; extensionId: string }>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright fixture signature.
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    });
    await context.route(`${ENDSTEP_ORIGIN}/**`, (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: fixtureHtml }),
    );
    // The background's public-metagame reads (ADR-0026) never reach the real site either: the service
    // worker's requests go through these routes too. A test that wants data routes it itself.
    await context.route(`${ENDSTEP_ORIGIN}/api/metagame/**`, (route) =>
      route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
    );
    await use(context);
    await context.close();
  },
  extensionId: async ({ context }, use) => {
    let [worker] = context.serviceWorkers();
    worker ??= await context.waitForEvent('serviceworker');
    await use(new URL(worker.url()).host);
  },
});

export const expect = test.expect;

/** Picks an option of a TapLens combobox (custom select): opens it, clicks the option. */
export const pick = async (scope: Locator | Page, label: string, option: string | RegExp) => {
  await scope.getByRole('combobox', { name: label, exact: true }).click();
  await scope.getByRole('option', { name: option, exact: typeof option === 'string' }).click();
};
