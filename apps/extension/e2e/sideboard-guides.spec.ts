import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * The dashboard's Sideboard view on the real extension (ADR-0036): format first, then a deck of
 * that format, then its matchups; recorded swaps surface without a saved guide; plans are picked on
 * the deck's own cards; the PDF is a branded decklist page and a guide-table page.
 */
const rpc = <T>(page: Page, type: string, data?: unknown) =>
  page
    .evaluate(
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
    .then((r) => r.res as T);

const axe = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target.join(' ')) }))).toEqual([]);
};

test('Sideboard view: format first, recorded swaps surface, plans picked on the deck, 2-page PDF', async ({
  context,
  extensionId,
}) => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  type Imported = { ok: boolean; deck: { id: string } };
  const red = await rpc<Imported>(popup, 'deck:import', {
    name: 'Mono Red',
    format: 'modern',
    text: '20 Mountain\n4 Lava Spike\n4 Rift Bolt\n\n3 Kor Firewalker\n2 Smash to Smithereens',
  });
  const deadpool = await rpc<Imported>(popup, 'deck:import', {
    name: 'Deadpool',
    format: 'commander',
    text: '1 Sol Ring\n1 Command Tower\n98 Island',
  });
  expect(red.ok && deadpool.ok).toBe(true);
  const game = (number: number, plan?: unknown) => ({
    number,
    onThePlay: number === 1,
    result: 'win',
    opponentCardsSeen: [],
    ...(plan ? { sideboardPlan: plan } : {}),
  });
  // Mono Red sideboarded against Burn last week; Deadpool was played most recently.
  await rpc(popup, 'match:save', {
    id: '00000000-0000-4000-8000-000000000101',
    startedAt: '2026-12-10T20:00:00.000Z',
    endedAt: '2026-12-10T20:30:00.000Z',
    format: 'modern',
    deckId: red.deck.id,
    opponentArchetypeId: 'modern-burn',
    result: 'win',
    games: [
      game(1),
      game(2, { in: [{ name: 'Kor Firewalker', count: 2 }], out: [{ name: 'Rift Bolt', count: 2 }] }),
    ],
  });
  await rpc(popup, 'match:save', {
    id: '00000000-0000-4000-8000-000000000102',
    startedAt: '2026-12-14T20:00:00.000Z',
    endedAt: '2026-12-14T21:00:00.000Z',
    format: 'commander',
    deckId: deadpool.deck.id,
    opponentArchetypeId: 'commander-edgar-markov',
    result: 'win',
    games: [game(1)],
  });

  const dashboard = await context.newPage();
  await dashboard.goto(`chrome-extension://${extensionId}/dashboard.html#sideboard`);
  const view = dashboard.getByRole('region', { name: 'Sideboard guides' });
  const formats = view.getByRole('group', { name: 'Format' });

  // Opens on the format played last; its deck; only its archetypes (never a Modern or Standard one).
  await expect(formats.getByRole('button', { name: 'Commander' })).toHaveAttribute('aria-pressed', 'true');
  await expect(view.getByRole('combobox', { name: 'Deck', exact: true })).toHaveText('Deadpool');
  await expect(view.getByText('This deck has no sideboard.')).toBeVisible();
  await view.getByRole('combobox', { name: 'Opponent archetype', exact: true }).click();
  await expect(dashboard.getByRole('option', { name: 'Edgar Markov' })).toBeVisible();
  await expect(dashboard.getByRole('option', { name: /Izzet Prowess|Burn/ })).toHaveCount(0);
  await dashboard.keyboard.press('Escape');

  // Modern: the swaps recorded against Burn are there without a saved guide.
  await formats.getByRole('button', { name: 'Modern' }).click();
  await expect(view.getByRole('combobox', { name: 'Deck', exact: true })).toHaveText('Mono Red');
  const table = view.getByRole('table', { name: 'Matchup plans' });
  const burn = table.getByRole('row', { name: /Burn/ });
  await expect(burn).toContainText('From last match');
  await expect(burn).toContainText('+2 Kor Firewalker');
  await expect(burn).toContainText('−2 Rift Bolt');
  await expect(view.getByText(/Filled in from your last match against Burn/)).toBeVisible();
  await axe(dashboard);

  // Tweak it with + and −: one more Kor Firewalker, one Lava Spike out; balanced; saved.
  const incoming = view.getByRole('group', { name: 'In — from your sideboard' });
  const outgoing = view.getByRole('group', { name: 'Out — from your main deck' });
  await incoming.getByRole('button', { name: 'Add one Kor Firewalker' }).click();
  await expect(incoming.getByRole('button', { name: 'Add one Kor Firewalker' })).toBeDisabled();
  await expect(view.getByText('3 in, 2 out: the deck size changes')).toBeVisible();
  await outgoing.getByRole('button', { name: 'Add one Lava Spike' }).click();
  await expect(view.getByText('+3 in / −3 out')).toBeVisible();
  await expect(view.getByText('Balanced')).toBeVisible();
  await view.getByLabel('Notes').fill('Side out burn spells on the draw');
  await view.getByRole('button', { name: 'Save guide' }).click();
  await expect(view.getByRole('status')).toHaveText('Guide saved.');
  await expect(burn).toContainText('Saved');
  await expect(burn).toContainText('+3 Kor Firewalker');

  // The overlay's source of truth now has it (the same message the game tab asks between games).
  const suggestion = await rpc<{ guide: { plan: unknown } | null }>(popup, 'sideboard:suggest', {
    deckId: red.deck.id,
    opponentArchetypeId: 'modern-burn',
  });
  expect(suggestion.guide?.plan).toEqual({
    in: [{ name: 'Kor Firewalker', count: 3 }],
    out: [
      { name: 'Lava Spike', count: 1 },
      { name: 'Rift Bolt', count: 2 },
    ],
  });

  // The PDF: decklist on page 1, the guide table on page 2, both branded.
  const [download] = await Promise.all([
    dashboard.waitForEvent('download'),
    view.getByRole('button', { name: /Download PDF/ }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('mono-red.pdf');
  const pdf = readFileSync(await download.path()).toString('latin1');
  expect(pdf.startsWith('%PDF-1.4')).toBe(true);
  expect(pdf.match(/\/Type \/Page /g)).toHaveLength(2);
  const [page1, page2] = [...pdf.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => m[1] ?? '');
  for (const page of [page1, page2]) {
    expect(page).toContain('(TapLens) Tj');
    // The publisher credit (configured name, its mark) and its link on every page (ADR-0037).
    expect(page).toContain('(Built by) Tj');
  }
  expect(pdf.match(/\/Subtype \/Link .*\/URI \(https:\/\/[^)]+\)/g)).toHaveLength(2);
  expect(page1).toContain('(Main deck \\(28\\)) Tj');
  expect(page1).toContain('(Sideboard \\(5\\)) Tj');
  expect(page2).toContain('(Sideboard guide) Tj');
  expect(page2).toContain('(+3 Kor Firewalker) Tj');
  expect(page2).toMatch(/\(Side out burn spells[^)]*\) Tj/); // wrapped in the Notes column
});

test('sideboarding confirmed in a match in progress shows in the Sideboard view at once (ADR-0037)', async ({
  context,
  extensionId,
}) => {
  const dashboard = await context.newPage();
  await dashboard.goto(`chrome-extension://${extensionId}/dashboard.html#sideboard`);
  // Same build: no update banner.
  expect(await rpc<string>(dashboard, 'runtime:build')).toMatch(/^[0-9a-f]{16}$/);
  const red = await rpc<{ ok: boolean; deck: { id: string } }>(dashboard, 'deck:import', {
    name: 'Mono Red',
    format: 'modern',
    text: '20 Mountain\n4 Lava Spike\n4 Rift Bolt\n\n3 Kor Firewalker\n2 Smash to Smithereens',
  });
  expect(red.ok).toBe(true);
  // What the overlay sends when the player confirms their sideboard before game 2 vs Tron.
  await rpc(dashboard, 'sideboard:observed', {
    matchId: '00000000-0000-4000-8000-000000000301',
    deckId: red.deck.id,
    format: 'modern',
    opponentArchetypeId: 'modern-tron',
    game: 2,
    in: [{ name: 'Smash to Smithereens', count: 2 }],
    out: [{ name: 'Lava Spike', count: 2 }],
  });
  await dashboard.reload();
  await expect(dashboard.getByRole('alert')).toHaveCount(0);
  const table = dashboard.getByRole('table', { name: 'Matchup plans' });
  const row = table.getByRole('row', { name: /Tron/ });
  await expect(row).toContainText('+2 Smash to Smithereens');
  await expect(row).toContainText('−2 Lava Spike');
  await expect(row).toContainText('From last match');
  await axe(dashboard);
});

test('AI import: prompt for one deck, pasted JSON previewed, confirmed guides saved to that deck only (ADR-0066)', async ({
  context,
  extensionId,
}) => {
  const dashboard = await context.newPage();
  await dashboard.goto(`chrome-extension://${extensionId}/dashboard.html#sideboard`);
  type Imported = { ok: boolean; deck: { id: string } };
  const red = await rpc<Imported>(dashboard, 'deck:import', {
    name: 'Mono Red',
    format: 'modern',
    text: '20 Mountain\n4 Lava Spike\n4 Rift Bolt\n\n3 Kor Firewalker\n2 Smash to Smithereens',
  });
  const hammer = await rpc<Imported>(dashboard, 'deck:import', {
    name: 'Hammer Time',
    format: 'modern',
    text: '4 Colossus Hammer\n56 Plains\n\n2 Wear // Tear',
  });
  expect(red.ok && hammer.ok).toBe(true);

  // The background re-checks everything: another deck's cards, or a format's stranger, write nothing.
  const plan = { in: [{ name: 'Kor Firewalker', count: 2 }], out: [{ name: 'Rift Bolt', count: 2 }] };
  expect(
    await rpc(dashboard, 'guide:import', {
      deckId: hammer.deck.id,
      guides: [{ opponentArchetypeId: 'modern-burn', plan, notes: '' }],
    }),
  ).toEqual({ ok: false, reason: 'cards' });
  expect(
    await rpc(dashboard, 'guide:import', {
      deckId: red.deck.id,
      guides: [{ opponentArchetypeId: 'pauper-burn', plan, notes: '' }],
    }),
  ).toEqual({ ok: false, reason: 'archetype' });

  await dashboard.reload();
  await dashboard.getByRole('tab', { name: 'AI import' }).click();
  const view = dashboard.getByRole('region', { name: 'Import a guide with AI' });
  const steps = view.getByRole('list', { name: 'How it works' });
  await expect(steps.locator('[aria-current="step"]')).toContainText('Copy the prompt');
  await view.getByRole('combobox', { name: 'Deck', exact: true }).click();
  await dashboard.getByRole('option', { name: 'Mono Red' }).click();
  await view.getByRole('button', { name: 'Copy AI prompt' }).click();
  // Granted or blocked, the prompt is always there to read, written for this deck.
  await expect(view.getByRole('status')).toHaveText(/Prompt copied|blocked the copy/);
  await view.getByText('See the prompt').click();
  await expect(view.getByRole('textbox', { name: 'See the prompt' })).toHaveValue(
    /Sideboard:\n3 Kor Firewalker/,
  );
  await axe(dashboard);

  const answer = `Sure! Here is the JSON:\n\`\`\`json\n${JSON.stringify({
    deck: 'Mono Red',
    matchups: [
      {
        opponent: 'Burn',
        in: [{ name: 'kor firewalker', count: 3 }],
        out: [{ name: 'Rift Bolt', count: 3 }],
        notes: 'Race them; <b>not</b> markup.',
      },
      {
        opponent: 'Tron',
        in: [{ name: 'Leyline of Sanctity', count: 2 }],
        out: [{ name: 'Lava Spike', count: 2 }],
      },
    ],
  })}\n\`\`\``;
  await view.getByLabel('The AI’s answer (JSON)').fill(answer);
  await view.getByRole('button', { name: 'Import JSON' }).click();

  await expect(view.getByRole('heading', { name: 'Review before importing' })).toBeFocused();
  await expect(view.getByText('1 selected · 1 of 2 ready')).toBeVisible();
  await expect(view.getByText('Leyline of Sanctity: not in this deck')).toBeVisible();
  // Notes are text, never HTML.
  await expect(view.getByText('Race them; <b>not</b> markup.')).toBeVisible();
  await expect(view.locator('b')).toHaveCount(0);
  await axe(dashboard);

  await view.getByRole('button', { name: 'Import 1 guide' }).click();
  await expect(view.getByRole('status')).toHaveText('1 guide imported for Mono Red.');
  await view.getByRole('button', { name: 'Open guides' }).click();
  const guides = dashboard.getByRole('region', { name: 'Sideboard guides' });
  await guides.getByRole('combobox', { name: 'Deck', exact: true }).click();
  await dashboard.getByRole('option', { name: 'Mono Red' }).click();
  const burn = guides.getByRole('table', { name: 'Matchup plans' }).getByRole('row', { name: /Burn/ });
  await expect(burn).toContainText('+3 Kor Firewalker');
  await expect(burn).toContainText('Saved');

  // The overlay's source of truth has it, for Mono Red only; Hammer Time has nothing.
  const forRed = await rpc<{ guide: { plan: unknown; notes: string } | null }>(
    dashboard,
    'sideboard:suggest',
    {
      deckId: red.deck.id,
      opponentArchetypeId: 'modern-burn',
    },
  );
  expect(forRed.guide).toMatchObject({
    plan: { in: [{ name: 'Kor Firewalker', count: 3 }], out: [{ name: 'Rift Bolt', count: 3 }] },
    notes: 'Race them; <b>not</b> markup.',
  });
  const forHammer = await rpc<{ guide: unknown }>(dashboard, 'sideboard:suggest', {
    deckId: hammer.deck.id,
    opponentArchetypeId: 'modern-burn',
  });
  expect(forHammer.guide).toBeNull();
});
