import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page, WebSocketRoute } from '@playwright/test';
import { ENDSTEP_ORIGIN } from '@taplens/shared/endstep';
import { expect, test } from './fixtures';

/**
 * ADR-0025 end to end, on the real build and a local stand-in of the game client (nothing reaches
 * endstep.cc): the match details give the format and the player's own deck, the game socket replays a
 * Pauper Bo3 against Azorius Ephemerate, the page itself answers the sideboarding prompt.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const gameHtml = readFileSync(path.join(here, '../src/lib/detection/fixtures/endstep-game.html'), 'utf8');
const MATCH_ID = '00000000-0000-4000-8000-0000000000e1';

const MAIN: Array<[string, number]> = [
  ['Lightning Bolt', 4],
  ['Chain Lightning', 4],
  ['Fireblast', 4],
  ['Rift Bolt', 4],
  ['Lava Dart', 4],
  ['Skewer the Critics', 4],
  ['Firebolt', 4],
  ['Galvanic Blast', 4],
  ['Mountain', 28],
];
const SIDE: Array<[string, number]> = [
  ['Pyroblast', 4],
  ['Red Elemental Blast', 3],
  ['Smash to Smithereens', 4],
  ['Electrickery', 4],
];
const expand = (list: Array<[string, number]>) => list.flatMap(([name, n]) => Array<string>(n).fill(name));
const OPTIONS = [...expand(MAIN), ...expand(SIDE)];
/** −2 Lava Dart, +2 Pyroblast: every main position but the first two Lava Darts, plus two Pyroblasts. */
const KEPT = [
  ...OPTIONS.slice(0, 60)
    .map((name, i) => [name, i] as const)
    .filter(
      ([name], i, all) =>
        name !== 'Lava Dart' || all.slice(0, i).filter(([n]) => n === 'Lava Dart').length >= 2,
    )
    .map(([, i]) => i),
  60,
  61,
];
const OPPONENT = [
  ['LAND_PLAYED', 'Snow-Covered Island'],
  ['SPELL_CAST', 'Preordain'],
  ['LAND_PLAYED', 'Perilous Landscape'],
  ['SPELL_CAST', 'Augur of Bolas'],
  ['SPELL_CAST', 'Plunder the Trollshaws'],
  ['LAND_PLAYED', 'Snow-Covered Plains'],
  ['LAND_PLAYED', 'Glacial Floodplain'],
  ['SPELL_CAST', 'Mulldrifter'],
  ['SPELL_CAST', 'Ephemerate'],
] as const;

const HAND = [
  'Lightning Bolt',
  'Chain Lightning',
  'Mountain',
  'Mountain',
  'Mountain',
  'Rift Bolt',
  'Lava Dart',
];
const hidden = Array.from({ length: 7 }, (_, i) => ({ id: 900 + i, name: 'Hidden card', faceDown: true }));
const state = (gameNumber: number, wins: [number, number], extra: Record<string, unknown> = {}) => ({
  type: 'GAME_STATE',
  protocolVersion: 1,
  payload: {
    status: 'ACTIVE',
    turnNumber: '0',
    activePlayerId: '0',
    matchScore: {
      gameNumber,
      gamesPlayed: wins[0] + wins[1],
      gamesPerMatch: 3,
      winsBySeat: wins,
      isMatchOver: false,
    },
    players: [
      {
        id: '0',
        librarySize: 53,
        handSize: 7,
        hand: HAND.map((name, i) => ({ id: gameNumber * 100 + i, name, ownerId: '0' })),
        battlefield: [],
        graveyard: [],
        exile: [],
      },
      { id: '1', librarySize: 53, handSize: 7, hand: hidden, battlefield: [], graveyard: [], exile: [] },
    ],
    stack: [],
    ...extra,
  },
});
const event = (payload: Record<string, unknown>) => ({ type: 'GAME_EVENT', protocolVersion: 1, payload });
const gameStart = (gameNumber: number, wins: [number, number]) => [
  state(gameNumber, wins),
  event({ type: 'GAME_STARTED', playerIndex: '0' }),
  event({ type: 'HAND_KEPT', playerIndex: '0' }),
  event({ type: 'TURN_BEGAN', playerIndex: '0', turnNumber: 1 }),
];

const gamePage = `<!doctype html><html><head><title>Game</title></head><body><div id="root">${gameHtml}</div>
<script>
  fetch('/api/matches/${MATCH_ID}').then((r) => r.json()).then(() => { window.__details = true; });
  window.__game = new WebSocket('wss://c1.endstep.cc/play/forge-b-m-1/ws');
  // The player keeps their hand: this tab plays the match (ADR-0060).
  window.__game.addEventListener('open', () => window.__game.send('{"type":"GAME_ACTION","payload":{"type":"KEEP_HAND"}}'));
</script></body></html>`;

/** Calls the real background through the @webext-core/messaging wire format. */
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

const setTheme = (page: Page, theme: string) =>
  page.evaluate(
    (value) =>
      (
        globalThis as unknown as { chrome: { storage: { local: { set: (v: object) => Promise<void> } } } }
      ).chrome.storage.local.set({ 'dashboard.theme.v1': value }),
    theme,
  );

const axe = async (page: Page) =>
  (
    await new AxeBuilder({ page })
      .include('taplens-overlay')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
  ).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);

const openGame = async (context: BrowserContext, details: unknown) => {
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.route(`${ENDSTEP_ORIGIN}/api/matches/**`, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(details) }),
  );
  await page.route(`${ENDSTEP_ORIGIN}/game/**`, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: gamePage }),
  );
  await page.goto(`${ENDSTEP_ORIGIN}/game/${MATCH_ID}`);
  return { page, errors };
};

const send = async (ws: WebSocketRoute, frames: unknown[]) => {
  for (const frame of frames) {
    ws.send(JSON.stringify(frame));
    await new Promise((r) => setTimeout(r, 5));
  }
};

test.describe('own deck from the game client, Pauper classification, learnt sideboarding (ADR-0025)', () => {
  test('captures the deck, ranks Azorius Ephemerate, suggests the usual swaps and records the real ones', async ({
    context,
    extensionId,
  }) => {
    test.setTimeout(120_000);
    let socket: WebSocketRoute | undefined;
    const submitted: string[] = [];
    await context.routeWebSocket(/wss:\/\/c1\.endstep\.cc\/play\/.*\/ws/, (ws) => {
      socket = ws;
      ws.onMessage((message) => {
        submitted.push(String(message));
      });
    });
    const { page: game, errors } = await openGame(context, {
      id: MATCH_ID,
      format: 'constructed',
      formatId: 'Pauper',
      participants: [{ username: 'me' }, { username: 'opponent' }],
      myDeck: expand(MAIN),
    });
    await expect.poll(() => socket !== undefined).toBe(true);
    const ws = socket as WebSocketRoute;

    // Game 1: the player's own deck, one card per row, with exact odds and the library counter.
    await send(ws, gameStart(1, [0, 0]));
    const overlay = game.getByRole('region', { name: 'TapLens' });
    const myDeck = overlay.getByRole('region', { name: 'My deck' });
    await expect(myDeck).toContainText('Synced', { timeout: 10_000 });
    await expect(myDeck).toContainText('53/60');
    await expect(myDeck).not.toContainText(/No deck selected|popup/i);
    await expect(myDeck.getByRole('listitem')).toHaveCount(MAIN.length);
    await expect(myDeck.getByRole('listitem').first()).toContainText('25/28Mountain');
    await expect(myDeck.getByRole('listitem').filter({ hasText: 'Fireblast' })).toContainText('4/4');
    await expect(myDeck.getByRole('listitem').filter({ hasText: 'Fireblast' })).toContainText('8%'); // 4 / 53

    // The opponent's nine cards: Pauper, Azorius Ephemerate first, nothing from another format.
    await send(
      ws,
      OPPONENT.map(([type, cardName]) => event({ type, playerIndex: '1', cardName })),
    );
    const opponent = overlay.getByRole('region', { name: 'Opponent' });
    await expect(opponent).toContainText('Pauper');
    await expect(opponent).toContainText('Azorius Ephemerate');
    await expect(opponent).toContainText('Jeskai Ephemerate 19%');
    await expect(opponent).not.toContainText(/Goryo|Dimir Terror \d/); // no Modern leak, no 0 % noise
    // The override offers Pauper archetypes only (one format: no format suffix).
    await expect(opponent.getByRole('combobox')).not.toContainText(/·|Goryo/);
    await expect(opponent.getByRole('listitem')).toHaveCount(OPPONENT.length);
    const signature = 'Signature card: typical of Azorius Ephemerate, the likely archetype';
    await expect(opponent.getByRole('img', { name: signature }).first()).toBeVisible();
    // The ◆ explains itself with a tooltip on the mark; no caption under the list (ADR-0038).
    await expect(opponent.getByRole('img', { name: signature }).first()).toHaveAttribute('title', signature);
    await expect(opponent.getByText(signature)).toHaveCount(0);

    // Two earlier matches with this deck against the archetype, sideboarded the same way.
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    const decks = await rpc<Array<{ id: string; name: string; origin?: string; format: string }>>(
      popup,
      'deck:list',
    );
    const captured = decks.find((d) => d.origin === 'synced');
    expect(captured).toMatchObject({ format: 'pauper' });
    for (const day of [10, 12])
      await rpc(popup, 'match:save', {
        id: `00000000-0000-4000-8000-0000000000${day}`,
        startedAt: `2026-12-${day}T20:00:00.000Z`,
        endedAt: `2026-12-${day}T20:30:00.000Z`,
        format: 'pauper',
        deckId: captured?.id,
        deckLink: 'exact',
        opponentArchetypeId: 'pauper-azorius-ephemerate',
        result: 'win',
        games: [
          { number: 1, onThePlay: true, result: 'loss', opponentCardsSeen: ['Ephemerate'] },
          {
            number: 2,
            onThePlay: false,
            result: 'win',
            opponentCardsSeen: [],
            sideboardPlan: { in: [{ name: 'Pyroblast', count: 2 }], out: [{ name: 'Lava Dart', count: 2 }] },
          },
        ],
      });

    // Between games: the prompt shows the deck and its sideboard; the overlay suggests the usual swaps.
    await send(ws, [
      event({ type: 'GAME_OUTCOME', playerIndex: '0' }),
      state(2, [1, 0], {
        pendingAction: {
          type: 'CHOOSE_CARDS',
          contextType: 'sideboard',
          cardOptions: OPTIONS.map((name, i) => ({ id: 1000 + i, name })),
          min: 60,
          max: 60,
          sideboardState: { mainCount: 60, mode: 'SIDEBOARD', self: 'EDITING', opponent: 'EDITING' },
        },
      }),
    ]);
    const plan = overlay.getByRole('region', { name: 'Sideboard plan vs Azorius Ephemerate' });
    await expect(plan).toBeVisible({ timeout: 10_000 });
    await expect(plan).toContainText('Your last swaps vs Azorius Ephemerate');
    await expect(plan).toContainText('Recorded matches: 2');
    await expect(plan).toContainText('−2Lava Dart');
    await expect(plan).toContainText('+2Pyroblast');
    await expect(overlay).toContainText('Between games');

    // Zero axe violations in every theme, rows and plan on screen.
    for (const theme of ['dark', 'light', 'endstep']) {
      await setTheme(popup, theme);
      await expect(game.locator('taplens-overlay')).toBeAttached();
      await expect
        .poll(() =>
          game.evaluate(() =>
            document
              .querySelector('taplens-overlay')
              ?.shadowRoot?.querySelector('[data-theme]')
              ?.getAttribute('data-theme'),
          ),
        )
        .toBe(theme);
      expect(await axe(game), theme).toEqual([]);
    }
    await setTheme(popup, 'dark');

    // The player answers the prompt in the page; game 2 runs on the sided list, with exact odds. Like the
    // real client (ADR-0053), the page sends the answer on its MAIN socket, never on the game one.
    const mainSent: string[] = [];
    await context.routeWebSocket(/wss:\/\/endstep\.cc\/ws(\?.*)?$/, (main) => {
      main.onMessage((message) => {
        mainSent.push(String(message));
      });
    });
    await game.evaluate(
      (kept) =>
        new Promise<void>((resolve) => {
          const main = new WebSocket('wss://endstep.cc/ws?mv=1');
          main.addEventListener('open', () => {
            main.send(
              JSON.stringify({
                type: 'GAME_ACTION',
                payload: { matchId: 'm', type: 'SIDEBOARD_SUBMIT', orderedCards: kept, promptVersion: 1 },
              }),
            );
            resolve();
          });
        }),
      KEPT,
    );
    await expect.poll(() => mainSent.length).toBe(1); // the page's frame reached the server untouched
    expect(JSON.parse(mainSent[0] ?? '{}')).toMatchObject({ payload: { type: 'SIDEBOARD_SUBMIT' } });
    // Nothing on the game socket but the player's own hand keep (the page's, ADR-0060).
    expect(submitted.filter((frame) => !frame.includes('KEEP_HAND'))).toEqual([]);
    await send(ws, gameStart(2, [1, 0]));
    await expect(myDeck.getByRole('listitem').filter({ hasText: 'Pyroblast' })).toContainText('2/2', {
      timeout: 10_000,
    });
    await expect(myDeck.getByRole('listitem').filter({ hasText: 'Lava Dart' })).toContainText('1/2'); // one in hand
    await expect(myDeck).toContainText('%');
    await expect(myDeck).not.toContainText('Exact odds are shown in game 1 only');

    // Won 2–0: the match is saved with the deck and the real sideboarding.
    await send(ws, [event({ type: 'GAME_OUTCOME', playerIndex: '0' })]);
    await expect
      .poll(async () => (await rpc<Array<{ id: string }>>(popup, 'matches:list')).length, { timeout: 10_000 })
      .toBe(3);
    const matches = await rpc<
      Array<{ id: string; deckId?: string; format: string; games: Array<{ sideboardPlan?: unknown }> }>
    >(popup, 'matches:list');
    const live = matches.find((m) => !m.id.endsWith('10') && !m.id.endsWith('12'));
    expect(live).toMatchObject({ deckId: captured?.id, format: 'pauper' });
    expect(live?.games[1]?.sideboardPlan).toEqual({
      in: [{ name: 'Pyroblast', count: 2 }],
      out: [{ name: 'Lava Dart', count: 2 }],
    });
    const deck = (await rpc<Array<{ id: string; sideboard: unknown[] }>>(popup, 'deck:list')).find(
      (d) => d.id === captured?.id,
    );
    expect(deck?.sideboard).toHaveLength(SIDE.length); // learnt from the prompt
    expect(errors).toEqual([]);
  });

  test('a collapsed overlay opens by itself to sideboard (no saved plan yet), folds back for game 2, and opens again to ask at match end (ADR-0040)', async ({
    context,
    extensionId,
  }) => {
    test.setTimeout(90_000);
    let socket: WebSocketRoute | undefined;
    await context.routeWebSocket(/wss:\/\/c1\.endstep\.cc\/play\/.*\/ws/, (ws) => {
      socket = ws;
    });
    // The player collapsed the overlay to its icon, and has never played this matchup.
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await popup.evaluate(() =>
      (
        globalThis as unknown as { chrome: { storage: { local: { set: (v: object) => Promise<void> } } } }
      ).chrome.storage.local.set({ 'overlay.collapsed.v1': true }),
    );
    const { page: game, errors } = await openGame(context, {
      id: MATCH_ID,
      format: 'constructed',
      formatId: 'Pauper',
      participants: [{ username: 'me' }, { username: 'opponent' }],
      myDeck: expand(MAIN),
    });
    await expect.poll(() => socket !== undefined).toBe(true);
    const ws = socket as WebSocketRoute;
    const icon = game.getByRole('button', { name: 'Open TapLens' });

    // Game 1, collapsed: it stays an icon while the game is played.
    await send(ws, gameStart(1, [0, 0]));
    await send(
      ws,
      OPPONENT.map(([type, cardName]) => event({ type, playerIndex: '1', cardName })),
    );
    await expect(icon).toBeVisible({ timeout: 10_000 });

    // Lost game 1 (the running score says so): sideboarding opens the overlay on the matchup's plan.
    await send(ws, [event({ type: 'GAME_OUTCOME', playerIndex: '1' }), state(2, [0, 1])]);
    const overlay = game.getByRole('region', { name: 'TapLens' });
    const plan = overlay.getByRole('region', { name: 'Sideboard plan vs Azorius Ephemerate' });
    await expect(plan).toBeVisible({ timeout: 10_000 });
    await expect(plan).toContainText('No saved plan vs Azorius Ephemerate yet');
    await expect(overlay).toContainText('Between games');
    expect(await axe(game)).toEqual([]);

    // Game 2 begins: back to the icon the player left.
    await send(ws, gameStart(2, [0, 1]));
    await expect(icon).toBeVisible({ timeout: 10_000 });

    // Lost 0–2: the match is over, the overlay opens to ask; the format's other archetypes are a pick away.
    await send(ws, [event({ type: 'GAME_OUTCOME', playerIndex: '1' })]);
    const question = overlay.getByRole('region', { name: 'Who was your opponent?' });
    await expect(question).toBeVisible({ timeout: 10_000 });
    await expect(question.getByRole('button').first()).toContainText('Azorius Ephemerate');
    const picker = question.getByRole('combobox', { name: 'Set the archetype' });
    await expect(picker.getByRole('option', { name: 'Azorius Ephemerate' })).toHaveCount(0);
    expect(await axe(game)).toEqual([]);
    // Not among the estimates: the first archetype the picker offers (Pauper only, by name).
    const [pickedId, pickedName] = await picker
      .locator('option')
      .nth(1)
      .evaluate((o) => [(o as HTMLOptionElement).value, o.textContent ?? ''] as const);
    expect(pickedId).toMatch(/^pauper-/);
    await picker.selectOption(pickedId);
    await expect(overlay.getByRole('status')).toHaveText(`Saved: ${pickedName}`);
    await expect(icon).toBeVisible({ timeout: 10_000 });
    await expect
      .poll(async () => (await rpc<Array<{ opponentArchetypeId?: string }>>(popup, 'matches:list')) ?? [])
      .toEqual([expect.objectContaining({ opponentArchetypeId: pickedId, result: 'loss' })]);
    expect(errors).toEqual([]);
  });

  test('Premodern from the match status; without a deck list, the cards drawn and played', async ({
    context,
  }) => {
    let socket: WebSocketRoute | undefined;
    await context.routeWebSocket(/wss:\/\/c1\.endstep\.cc\/play\/.*\/ws/, (ws) => {
      socket = ws;
    });
    const { page: game } = await openGame(context, {
      id: MATCH_ID,
      format: 'constructed',
      formatId: 'casual',
    });
    await expect.poll(() => socket !== undefined).toBe(true);
    const ws = socket as WebSocketRoute;
    await send(ws, [
      {
        type: 'MATCH_STATUS',
        payload: { matchId: MATCH_ID, status: 'active', format: 'constructed', formatId: 'Premodern' },
      },
      ...gameStart(1, [0, 0]),
      event({ type: 'SPELL_CAST', playerIndex: '1', cardName: 'Goblin Lackey' }),
    ]);
    const overlay = game.getByRole('region', { name: 'TapLens' });
    const myDeck = overlay.getByRole('region', { name: 'My deck' });
    await expect(overlay.getByRole('region', { name: 'Opponent' })).toContainText('Premodern', {
      timeout: 10_000,
    });
    await expect(overlay.getByRole('region', { name: 'Opponent' })).toContainText('Goblins');
    await expect(myDeck).toContainText('Drawn and played');
    await expect(myDeck.getByRole('listitem').filter({ hasText: 'Mountain' })).toContainText('3×');
    await expect(myDeck).toContainText('TapLens reads your deck from the game client');
    expect(await axe(game)).toEqual([]);
  });

  test('Premodern with the client’s deck: one row per card, a UW opponent, never the inert icon', async ({
    context,
  }) => {
    let socket: WebSocketRoute | undefined;
    await context.routeWebSocket(/wss:\/\/c1\.endstep\.cc\/play\/.*\/ws/, (ws) => {
      socket = ws;
    });
    const goblins: Array<[string, number]> = [
      ['Goblin Lackey', 4],
      ['Goblin Matron', 3],
      ['Goblin Ringleader', 2],
      ['Goblin Warchief', 4],
      ['Siege-Gang Commander', 2],
      ['Goblin Piledriver', 4],
      ['Mogg War Marshal', 4],
      ['Gempalm Incinerator', 3],
      ['Goblin Sharpshooter', 1],
      ['Skirk Prospector', 2],
      ['Goblin Recruiter', 1],
      ['Pyrokinesis', 2],
      ['Price of Progress', 2],
      ['Rishadan Port', 4],
      ['Wooded Foothills', 4],
      ['Mountain', 18],
    ];
    const { page: game, errors } = await openGame(context, {
      id: MATCH_ID,
      format: 'constructed',
      formatId: 'Premodern',
      myDeck: expand(goblins),
    });
    await expect.poll(() => socket !== undefined).toBe(true);
    const ws = socket as WebSocketRoute;
    await send(ws, [
      { type: 'MATCH_STATUS', payload: { matchId: MATCH_ID, status: 'active', formatId: 'Premodern' } },
      ...gameStart(1, [0, 0]),
      ...['Tundra', 'Brainstorm', 'Swords to Plowshares', 'Counterspell', 'Exalted Angel'].map((cardName) =>
        event({ type: 'SPELL_CAST', playerIndex: '1', cardName }),
      ),
    ]);
    const overlay = game.getByRole('region', { name: 'TapLens' });
    const myDeck = overlay.getByRole('region', { name: 'My deck' });
    await expect(myDeck.getByRole('listitem')).toHaveCount(goblins.length, { timeout: 10_000 });
    await expect(overlay.getByRole('region', { name: 'Opponent' })).toContainText('Premodern');
    await expect(overlay.getByRole('region', { name: 'Opponent' }).getByRole('listitem')).toHaveCount(5);
    await send(ws, [
      event({ type: 'GAME_OUTCOME', playerIndex: '1' }),
      state(2, [0, 1], {
        pendingAction: {
          type: 'CHOOSE_CARDS',
          contextType: 'sideboard',
          cardOptions: expand(goblins).map((name, i) => ({ id: 2000 + i, name })),
          min: 60,
          max: 60,
          sideboardState: { mainCount: 60, mode: 'SIDEBOARD', self: 'EDITING', opponent: 'EDITING' },
        },
      }),
    ]);
    await expect(overlay).toContainText('Between games');
    await expect(game.getByRole('status', { name: /temporarily unavailable/ })).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test.describe('every saved deck, every format, from the deck list (ADR-0026)', () => {
  const PREMODERN = '00000000-0000-4000-8000-00000000d001';
  const DUEL = '00000000-0000-4000-8000-00000000d002';
  const HIGHLANDER = '00000000-0000-4000-8000-00000000d003';
  const details: Record<string, unknown> = {
    [PREMODERN]: {
      id: PREMODERN,
      name: 'Goblins',
      format: 'constructed',
      formatId: 'Premodern',
      folderId: 'f2',
      cards: [
        { name: 'Goblin Lackey', quantity: 4 },
        { name: 'Mountain', quantity: 56 },
      ],
      sideboard: [{ name: 'Pyroblast', quantity: 4 }],
    },
    [DUEL]: {
      id: DUEL,
      name: 'Atraxa',
      format: 'commander',
      formatId: 'duel-commander',
      commanders: [{ name: 'Atraxa, Grand Unifier', quantity: 1 }],
      cards: [{ name: 'Sol Ring', quantity: 1 }],
      sideboard: [],
    },
    [HIGHLANDER]: {
      id: HIGHLANDER,
      name: 'Doomsday',
      format: 'constructed',
      formatId: 'canadian-highlander',
      cards: [{ name: 'Doomsday', quantity: 1 }],
      sideboard: [],
    },
  };

  test('the client lists them, TapLens reads the new ones with cookies only, then never again', async ({
    context,
    extensionId,
  }) => {
    const reads: Array<{ id: string; authorization: string | undefined }> = [];
    await context.route(`${ENDSTEP_ORIGIN}/api/decks/*`, (route) => {
      const id = new URL(route.request().url()).pathname.split('/').pop() ?? '';
      reads.push({ id, authorization: route.request().headers().authorization });
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(details[id]),
      });
    });
    await context.route(`${ENDSTEP_ORIGIN}/api/decks`, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          Object.values(details).map((d) => {
            const { cards: _c, sideboard: _s, commanders: _k, ...meta } = d as Record<string, unknown>;
            return { ...meta, cardCount: 60 };
          }),
        ),
      }),
    );
    await context.route(`${ENDSTEP_ORIGIN}/api/folders`, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { id: 'f1', name: 'Paper', parentId: null },
          { id: 'f2', name: 'Premodern', parentId: 'f1' },
        ]),
      }),
    );
    const decksPage = `<!doctype html><html><head><title>Decks</title></head><body><div id="root"></div>
<script>
  // The client's own requests carry its bearer; TapLens's reads must not.
  const auth = { headers: { Authorization: 'Bearer page-secret' } };
  fetch('/api/folders', auth).then(() => fetch('/api/decks', auth));
</script></body></html>`;
    await context.route(`${ENDSTEP_ORIGIN}/decks`, (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: decksPage }),
    );

    const page = await context.newPage();
    await page.goto(`${ENDSTEP_ORIGIN}/decks`);
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    type Saved = { name: string; format: string; folder?: string; mainboard: Array<{ name: string }> };
    await expect
      .poll(async () => (await rpc<Saved[]>(popup, 'deck:list')).length, { timeout: 10_000 })
      .toBe(3);
    const saved = await rpc<Saved[]>(popup, 'deck:list');
    expect(saved.map((d) => [d.name, d.format, d.folder ?? null]).sort()).toEqual([
      ['Atraxa', 'commander', null],
      ['Doomsday', 'other', null],
      ['Goblins', 'premodern', 'Paper / Premodern'],
    ]);
    expect(saved.find((d) => d.name === 'Atraxa')?.mainboard.map((c) => c.name)).toContain(
      'Atraxa, Grand Unifier',
    );
    expect(reads.map((r) => r.id).sort()).toEqual([PREMODERN, DUEL, HIGHLANDER].sort());
    expect(reads.every((r) => r.authorization === undefined)).toBe(true);

    // Next visit: nothing changed on the client, nothing is read again.
    await page.reload();
    await page.waitForTimeout(1500);
    expect(reads).toHaveLength(3);
  });
});

test.describe('overlay height: no nested scrollbars', () => {
  /** A typical 60-card list: 24 different cards, the most rows a constructed deck usually has. */
  const deck: Array<[string, number]> = [
    ['Swords to Plowshares', 4],
    ['Brainstorm', 4],
    ['Counterspell', 4],
    ['Force Spike', 2],
    ['Mana Leak', 2],
    ['Impulse', 2],
    ['Fact or Fiction', 3],
    ['Exalted Angel', 3],
    ['Meddling Mage', 2],
    ['Nevinyrral’s Disk', 1],
    ['Wrath of God', 2],
    ['Disenchant', 1],
    ['Absorb', 2],
    ['Accumulated Knowledge', 2],
    ['Morphling', 1],
    ['Decree of Justice', 1],
    ['Tundra', 4],
    ['Flooded Strand', 4],
    ['Adarkar Wastes', 2],
    ['Coastal Tower', 2],
    ['Mishra’s Factory', 2],
    ['Faerie Conclave', 1],
    ['Plains', 4],
    ['Island', 5],
  ];

  test('grows with a 60-card deck without scrolling; a short window gets one capped, focusable scroll region', async ({
    context,
  }) => {
    expect(deck.reduce((n, [, c]) => n + c, 0)).toBe(60);
    let socket: WebSocketRoute | undefined;
    await context.routeWebSocket(/wss:\/\/c1\.endstep\.cc\/play\/.*\/ws/, (ws) => {
      socket = ws;
    });
    const { page: game, errors } = await openGame(context, {
      id: MATCH_ID,
      format: 'constructed',
      formatId: 'Premodern',
      myDeck: expand(deck),
    });
    await game.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(() => socket !== undefined).toBe(true);
    await send(socket as WebSocketRoute, [
      { type: 'MATCH_STATUS', payload: { matchId: MATCH_ID, status: 'active', formatId: 'Premodern' } },
      ...gameStart(1, [0, 0]),
    ]);
    const overlay = game.getByRole('region', { name: 'TapLens' });
    await expect(overlay.getByRole('region', { name: 'My deck' }).getByRole('listitem')).toHaveCount(
      deck.length,
      {
        timeout: 10_000,
      },
    );

    // The body's real scroll state and its CSS fade (a scroll-driven mask: full box when no fade).
    const body = overlay.getByRole('group', { name: 'TapLens' });
    const scrollState = () =>
      body.evaluate((el) => ({
        overflow: el.scrollHeight - el.clientHeight,
        atEnd: el.scrollTop + el.clientHeight >= el.scrollHeight - 1,
        fade: getComputedStyle(el).maskSize === '100% 100%',
      }));

    // Desktop: the whole list at its natural height, nothing to scroll, no fade, inside the viewport.
    expect(await scrollState()).toEqual({ overflow: 0, atEnd: true, fade: false });
    const tall = await overlay.boundingBox();
    expect(tall && tall.y >= 0 && tall.y + tall.height <= 900).toBe(true);

    // Short window: the panel stops 16 px from the edges and only its body scrolls, with a fade.
    await game.setViewportSize({ width: 1280, height: 560 });
    await expect.poll(scrollState).toMatchObject({ atEnd: false, fade: true });
    expect((await scrollState()).overflow).toBeGreaterThan(0);
    const capped = await overlay.boundingBox();
    expect(capped && capped.y >= 8 && capped.y + capped.height <= 560 - 8).toBe(true);
    expect(capped?.height).toBeLessThanOrEqual(560 - 32 + 1);
    await expect(overlay.getByRole('button', { name: 'Collapse TapLens' })).toBeInViewport();

    // Keyboard: the body is a tab stop; End reaches the last card and the fade goes away.
    await body.focus();
    await expect(body).toBeFocused();
    await game.keyboard.press('End');
    await expect.poll(scrollState).toMatchObject({ atEnd: true, fade: false });
    // Reduced motion (the global rule forces animation-duration: 1ms): the fade still follows the scroll.
    await game.emulateMedia({ reducedMotion: 'reduce' });
    await game.keyboard.press('Home');
    await expect.poll(scrollState).toMatchObject({ atEnd: false, fade: true });
    await game.keyboard.press('End');
    await expect.poll(scrollState).toMatchObject({ atEnd: true, fade: false });
    expect(await axe(game)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
