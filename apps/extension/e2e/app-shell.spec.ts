import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { createBackup, type Deck, type Match } from '@taplens/shared';
import { ENDSTEP_ORIGIN } from '@taplens/shared/endstep';
import { expect, pick, test } from './fixtures';

/** Calls the real background through the @webext-core/messaging wire format. */
const rpc = <T>(page: Page, type: string, data?: unknown) =>
  page.evaluate(
    ([t, d]) =>
      new Promise<{ res?: T; err?: unknown }>((resolve) =>
        (
          globalThis as unknown as {
            chrome: { runtime: { sendMessage: (m: unknown, cb: (r: { res?: T }) => void) => void } };
          }
        ).chrome.runtime.sendMessage({ id: 1, type: t, data: d, timestamp: Date.now() }, resolve),
      ),
    [type, data] as const,
  );

const axe = async (page: Page, what: string) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target.join(' ')) })),
    what,
  ).toEqual([]);
};

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const revision = id(500);
const deck: Deck = {
  id: id(400),
  name: 'Kuldotha Red',
  format: 'pauper',
  mainboard: [
    { name: 'Monastery Swiftspear', count: 4 },
    { name: 'Mountain', count: 16 },
  ],
  sideboard: [{ name: 'Pyroblast', count: 4 }],
  revisions: [
    {
      id: revision,
      added: [{ name: 'Fireblast', count: 2 }],
      removed: [],
      createdAt: '2026-12-02T00:00:00.000Z',
    },
  ],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const match = (n: number, overrides: Partial<Match> = {}): Match => ({
  id: id(n),
  startedAt: `2026-12-${String(n).padStart(2, '0')}T20:00:00.000Z`,
  endedAt: `2026-12-${String(n).padStart(2, '0')}T20:40:00.000Z`,
  format: 'pauper',
  deckId: deck.id,
  opponentArchetypeId: 'pauper-dimir-terror',
  games: [
    { number: 1, onThePlay: true, result: 'win', opponentCardsSeen: ['Tolarian Terror'] },
    { number: 2, onThePlay: false, result: 'win', opponentCardsSeen: ['Counterspell'] },
  ],
  result: 'win',
  ...overrides,
});

const VIEWS = [
  ['overview', 'Overview'],
  ['matches', 'Matches'],
  ['decks', 'Decks'],
  ['sideboard', 'Sideboard'],
  ['settings', 'Settings'],
] as const;

test.describe('dashboard app shell', () => {
  test('every section passes axe in the Dark, Light and Endstep themes', async ({ context, extensionId }) => {
    test.setTimeout(210_000); // 3 themes × (5 sections + 1 tab + 2 popups) axe audits
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
    const backup = createBackup(
      [match(1), match(2, { result: 'loss', deckRevisionId: revision }), match(3, { format: 'modern' })],
      [deck],
      new Date('2026-12-10T00:00:00.000Z'),
    );
    const imported = await rpc<{ ok: boolean }>(page, 'backup:import', JSON.stringify(backup));
    expect(imported.res).toMatchObject({ ok: true, matches: 3 });
    await page.reload();

    for (const theme of ['dark', 'light', 'endstep'] as const) {
      await page.evaluate(
        (t) =>
          (
            globalThis as unknown as {
              chrome: { storage: { local: { set: (v: unknown) => Promise<void> } } };
            }
          ).chrome.storage.local.set({ 'dashboard.theme.v1': t }),
        theme,
      );
      await page.reload();
      for (const [view, title] of VIEWS) {
        await page.goto(`chrome-extension://${extensionId}/dashboard.html#${view}`);
        await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(page.getByText('3 matches on this device')).toBeVisible();
        await axe(page, `${theme} · ${view}`);
      }
      // The Sideboard view's second tab: the opponent deck names (ADR-0055).
      await page.goto(`chrome-extension://${extensionId}/dashboard.html#sideboard`);
      await page.getByRole('tab', { name: 'Opponent decks' }).click();
      await expect(page.getByRole('region', { name: 'Opponent deck names' })).toBeVisible();
      await axe(page, `${theme} · sideboard opponent decks`);
      // Open popups and dialogs too: a filter listbox and the deck import dialog.
      await page.goto(`chrome-extension://${extensionId}/dashboard.html#overview`);
      await page.getByRole('group', { name: 'Filters' }).getByRole('combobox', { name: 'Deck' }).click();
      await expect(page.getByRole('listbox')).toBeVisible();
      await axe(page, `${theme} · filter listbox`);
      await page.keyboard.press('Escape');
      await page.goto(`chrome-extension://${extensionId}/dashboard.html#decks`);
      await page.getByRole('button', { name: 'Import from text' }).click();
      const dialog = page.getByRole('dialog', { name: 'Import from text' });
      await expect(dialog).toBeVisible();
      await axe(page, `${theme} · import dialog`);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(page.getByRole('button', { name: 'Import from text' })).toBeFocused(); // focus returns
      await page.getByRole('button', { name: 'Report a bug' }).click();
      await expect(page.getByRole('dialog', { name: 'Report a bug' })).toBeVisible();
      await axe(page, `${theme} · bug-report dialog`);
      await page.keyboard.press('Escape');
    }
  });

  test('header: share copies the site link with a confirmation; the round bug button opens the report', async ({
    context,
    extensionId,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/dashboard.html#matches`);
    // No share sheet in headless Chromium on Linux: the clipboard fallback is what runs here.
    const share = page.getByRole('button', { name: 'Share TapLens' });
    await expect(share).toHaveAttribute('title', 'Share TapLens'); // tooltip
    await share.click();
    await expect(page.getByRole('status').filter({ hasText: 'Link copied' })).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toMatch(/^https?:\/\//);

    // The same report as the popup, from any section, keyboard only; Esc returns focus to the icon.
    const bug = page.getByRole('button', { name: 'Report a bug' });
    await bug.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Report a bug' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Diagnostic snapshot (no personal data)')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Send report' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(bug).toBeFocused();
    const box = await bug.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44); // touch target
    expect(box?.height).toBeGreaterThanOrEqual(44);
  });

  test('dark by default; Settings switches the theme, System follows the OS, the choice is remembered', async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage();
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(`chrome-extension://${extensionId}/dashboard.html#settings`);
    const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await background()).toBe('rgb(7, 9, 12)'); // dark ink-950, even on a light OS

    const themes = page.getByRole('group', { name: 'Theme' });
    await themes.getByRole('radio', { name: /^System/ }).check();
    expect(await background()).toBe('rgb(242, 244, 247)'); // light ink-950: follows the OS
    await page.emulateMedia({ colorScheme: 'dark' });
    expect(await background()).toBe('rgb(7, 9, 12)');

    await themes.getByRole('radio', { name: /^Tabletop/ }).check();
    expect(await background()).toBe('rgb(17, 14, 10)'); // endstep ink-950 (warm charcoal)
    // Keyboard: arrows move within the radio group (one tab stop).
    await page.keyboard.press('ArrowLeft');
    await expect(themes.getByRole('radio', { name: /^Light/ })).toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('Tabletop: chosen in Settings, it repaints the open game overlay live and survives reloads', async ({
    context,
    extensionId,
  }) => {
    const game = await context.newPage();
    await game.goto(`${ENDSTEP_ORIGIN}/`);
    const logo = game.getByRole('button', { name: 'Open your TapLens dashboard' });
    await expect(logo).toBeVisible();
    const color = () => logo.evaluate((el) => getComputedStyle(el).color);
    expect(await color()).toBe('rgb(95, 240, 174)'); // default: emerald lens-400

    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/dashboard.html#settings`);
    await page
      .getByRole('group', { name: 'Theme' })
      .getByRole('radio', { name: /^Tabletop/ })
      .check();
    const surfaces = () =>
      page.evaluate(() => {
        const style = getComputedStyle(document.body);
        return [style.backgroundColor, style.color];
      });
    expect((await surfaces())[0]).toBe('rgb(17, 14, 10)'); // warm charcoal page

    // No reload: the game tab's overlay follows at once — antique gold signal, parchment text.
    await expect(game.locator('[data-theme]')).toHaveAttribute('data-theme', 'endstep');
    await expect.poll(color).toBe('rgb(212, 168, 79)');
    await expect(game.getByRole('region', { name: 'TapLens' })).toHaveCSS('color', 'rgb(216, 201, 166)');

    await page.reload();
    await game.reload();
    await expect(page.getByRole('radio', { name: /^Tabletop/ })).toBeChecked();
    expect((await surfaces())[0]).toBe('rgb(17, 14, 10)');
    await expect(logo).toHaveCSS('color', 'rgb(212, 168, 79)');
  });

  test('keyboard: skip link, sections, filters and the language switcher', async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
    const backup = createBackup([match(1), match(2, { result: 'loss' })], [deck], new Date());
    await rpc(page, 'backup:import', JSON.stringify(backup));
    await page.reload();

    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeFocused();

    await page
      .getByRole('navigation', { name: 'Dashboard sections' })
      .getByRole('link', { name: 'Matches' })
      .focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Matches' })).toBeFocused();
    await expect(page).toHaveURL(/#matches$/);

    const result = page.getByRole('group', { name: 'Filters' }).getByRole('combobox', { name: 'Result' });
    await result.focus();
    await page.keyboard.press('ArrowDown'); // opens on "All"
    await page.keyboard.press('ArrowDown'); // Win
    await page.keyboard.press('ArrowDown'); // Loss
    await page.keyboard.press('Enter');
    await expect(result).toHaveText('Result: Loss');
    await expect(page.getByRole('list', { name: 'Active filters' })).toContainText('Result: Loss');
    await expect(page.getByRole('row')).toHaveCount(2); // header + the lost match
    await page.getByRole('button', { name: 'Reset filters' }).click();
    await expect(page.getByRole('row')).toHaveCount(3);

    await page
      .getByRole('navigation', { name: 'Dashboard sections' })
      .getByRole('link', { name: 'Settings' })
      .click();
    await pick(page, 'Language', 'Italiano');
    await expect(page.getByRole('heading', { level: 1, name: 'Impostazioni' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'it-IT');
    await pick(page, 'Lingua', 'Automatica (browser)');
  });

  test('narrow screens: the sidebar becomes a drawer, nothing overflows at 375 px', async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
    await expect(page.getByRole('navigation', { name: 'Dashboard sections' })).toBeHidden();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Open menu' }).click();
    const drawer = page.getByRole('dialog', { name: 'Dashboard sections' });
    await expect(drawer).toBeVisible();
    await axe(page, 'drawer');
    await drawer.getByRole('link', { name: 'Settings' }).click();
    await expect(drawer).toBeHidden();
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    const overflowSettings = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflowSettings).toBeLessThanOrEqual(0);
    await axe(page, 'narrow · settings');
  });

  test('a backup carries sideboard guides, custom deck names and the active deck to another browser', async ({
    context,
    extensionId,
  }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/dashboard.html#settings`);
    // This browser already knows "Jund Lands" under its own id.
    const local = { id: 'custom:pauper:local01', name: 'Jund Lands', format: 'pauper' };
    await page.evaluate(
      (list) =>
        (
          globalThis as unknown as { chrome: { storage: { local: { set: (v: unknown) => Promise<void> } } } }
        ).chrome.storage.local.set({ 'archetypes.custom.v1': list }),
      [local],
    );
    const theirs = 'custom:pauper:other9';
    const backup = createBackup(
      [match(1, { opponentArchetypeId: theirs })],
      [deck],
      new Date('2026-12-18T00:00:00.000Z'),
      {
        guides: [
          {
            id: id(600),
            deckId: deck.id,
            opponentArchetypeId: theirs,
            plan: { in: [{ name: 'Pyroblast', count: 2 }], out: [{ name: 'Mountain', count: 2 }] },
            notes: 'Keep the hand fast.',
            updatedAt: '2026-12-17T00:00:00.000Z',
          },
        ],
        customArchetypes: [
          { id: theirs, name: 'jund  LANDS', format: 'pauper' },
          { id: 'custom:pauper:new001', name: 'Mono-Green Tron', format: 'pauper' },
        ],
        activeDeckId: deck.id,
      },
    );
    await page.getByLabel('Import a backup').setInputFiles({
      name: 'taplens-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup)),
    });
    await expect(
      page.getByText('Imported 1 matches, 1 decks and 1 sideboard plans (0 skipped).'),
    ).toBeVisible();

    const exported = await rpc<{
      version: number;
      matches: Match[];
      guides: Array<{ opponentArchetypeId: string; notes: string }>;
      customArchetypes: Array<{ id: string; name: string }>;
      activeDeckId: string;
    }>(page, 'backup:export');
    expect(exported.res?.version).toBe(2);
    // Same name, same format: the imported deck name joins the local one, with its match and guide.
    expect(exported.res?.customArchetypes.map((a) => a.name)).toEqual(['Jund Lands', 'Mono-Green Tron']);
    expect(exported.res?.matches.map((m) => m.opponentArchetypeId)).toEqual([local.id]);
    expect(exported.res?.guides).toMatchObject([
      { opponentArchetypeId: local.id, notes: 'Keep the hand fast.' },
    ]);
    expect(exported.res?.activeDeckId).toBe(deck.id);

    // Importing the same file again changes nothing (idempotent).
    await rpc(page, 'backup:import', JSON.stringify(backup));
    const again = await rpc<{ guides: unknown[]; customArchetypes: unknown[] }>(page, 'backup:export');
    expect(again.res?.guides).toHaveLength(1);
    expect(again.res?.customArchetypes).toHaveLength(2);
  });

  test('the sidebar credits the publisher with safe external links', async ({ context, extensionId }) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/dashboard.html`);
    const sidebar = page.getByRole('complementary');
    await expect(sidebar.getByText(/^v\d+\.\d+\.\d+$/)).toBeVisible();
    for (const link of await sidebar.getByRole('link', { name: /new tab/ }).all()) {
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(await link.getAttribute('href')).toMatch(/^https?:\/\//);
    }
    await expect(sidebar.getByRole('link', { name: /Privacy policy/ })).toHaveAttribute('href', /\/privacy$/);
  });
});
