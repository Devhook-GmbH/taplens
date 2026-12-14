import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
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

/** A finished match as the content script sends it, with the player's own game-1 cards (ADR-0019). */
const finishedMatch = (n: number, own: Array<{ name: string; count: number }>) => ({
  id: `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`,
  startedAt: '2026-12-14T20:00:00.000Z',
  endedAt: '2026-12-14T20:30:00.000Z',
  format: 'other',
  games: [
    { number: 1, onThePlay: true, result: 'win', opponentCardsSeen: ['Counterspell'], ownCardsSeen: own },
  ],
  result: 'win',
});
const burnSeen = [
  { name: 'Goblin Guide', count: 2 },
  { name: 'Lava Spike', count: 1 },
  { name: 'Rift Bolt', count: 1 },
  { name: 'Lightning Bolt', count: 2 },
  { name: 'Mountain', count: 3 },
];

const axe = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target.join(' ')) }))).toEqual([]);
};

test.describe('own-deck recognition and card-diff revisions (ADR-0019)', () => {
  test('a swap of two cards in the active deck becomes a revision with its own win rate', async ({
    context,
    extensionId,
  }) => {
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await popup.getByRole('button', { name: 'Import from text' }).click();
    const dialog = popup.getByRole('dialog', { name: 'Import from text' });
    await dialog.getByLabel('Name').fill('Mono Red');
    await pick(dialog, 'Format', 'Modern');
    await dialog
      .getByLabel('Decklist')
      .fill('20 Mountain\n4 Goblin Guide\n4 Lava Spike\n4 Rift Bolt\n4 Lightning Bolt');
    await dialog.getByRole('button', { name: 'Save deck' }).click();
    await expect(popup.getByRole('status')).toHaveText('Deck saved and selected.');

    const saved = await rpc(
      popup,
      'match:save',
      finishedMatch(1, [...burnSeen, { name: 'Searing Blaze', count: 2 }]),
    );
    expect(saved.err).toBeUndefined();

    const dashboard = await context.newPage();
    await dashboard.goto(`chrome-extension://${extensionId}/dashboard.html#decks`);
    const decks = dashboard.getByRole('region', { name: 'Decks and card changes' });
    await decks.getByText('Mono Red').click();
    await expect(decks.getByRole('row', { name: /\+2 Searing Blaze/ })).toBeVisible();
    await decks.getByText('Cards taken out').click();
    await decks.getByRole('textbox', { name: /Play only shows/ }).fill('2 Rift Bolt');
    await decks.getByRole('button', { name: 'Save' }).click();
    await expect(decks.getByText('+2 Searing Blaze · −2 Rift Bolt')).toBeVisible();
    await axe(dashboard);
  });

  test('an unknown deck is catalogued from the cards seen, named after its archetype, and renamable', async ({
    context,
    extensionId,
  }) => {
    const dashboard = await context.newPage();
    await dashboard.goto(`chrome-extension://${extensionId}/dashboard.html#decks`);
    const saved = await rpc(dashboard, 'match:save', finishedMatch(2, burnSeen));
    expect(saved.err).toBeUndefined();
    await dashboard.reload();

    const decks = dashboard.getByRole('region', { name: 'Decks and card changes' });
    await expect(decks.getByText('Detected')).toBeVisible();
    await decks.getByText('Burn', { exact: true }).click();
    await decks.getByRole('button', { name: 'Rename' }).click();
    await decks.getByRole('textbox', { name: 'Deck name' }).fill('My Burn');
    await decks.getByRole('button', { name: 'Save' }).click();
    await expect(decks.getByText('My Burn')).toBeVisible();

    // The format was inferred from card legality; the player can correct it.
    await dashboard
      .getByRole('navigation', { name: 'Dashboard sections' })
      .getByRole('link', { name: 'Matches' })
      .click();
    await dashboard.getByRole('button', { name: 'Details' }).click();
    await expect(dashboard.getByText(/Detected from (card legality|the archetype)/)).toBeVisible();
    await pick(dashboard, 'Format of this match', 'Legacy');
    await expect(dashboard.getByText('Detected from your choice')).toBeVisible();
    await axe(dashboard);
  });
});
