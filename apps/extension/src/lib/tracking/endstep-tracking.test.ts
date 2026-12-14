import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type Match, MatchSchema } from '@taplens/shared';
import { BRIDGE_SOURCE } from '@taplens/shared/endstep/bridge';
import { projectFrame } from '@taplens/shared/endstep/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MatchDetector } from '../detection/match-detector';
import { createEndstepTracking } from './endstep-tracking';

const fixture = JSON.parse(
  readFileSync(resolve('../../packages/shared/src/endstep/fixtures/game-stream-bo3.json'), 'utf8'),
) as { frames: unknown[]; viewerSeat: string };
const GAME_HTML = readFileSync(resolve('src/lib/detection/fixtures/endstep-game.html'), 'utf8');
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Delivers a bridge message exactly as the tap would (same window, own origin). */
const fromTap = (data: unknown, source: unknown = window, origin = window.location.origin) =>
  window.dispatchEvent(new MessageEvent('message', { data, source: source as Window, origin }));

const setup = () => {
  const app = document.createElement('div');
  document.body.append(app);
  app.insertAdjacentHTML('beforeend', GAME_HTML);
  const detector = new MatchDetector(document, undefined, { schedule: (cb) => queueMicrotask(cb) });
  const saved: Match[] = [];
  const report = vi.fn();
  const tracking = createEndstepTracking({
    win: window,
    detector,
    saveMatch: async (match) => {
      saved.push(match);
    },
    report,
    now: () => new Date('2026-12-13T21:00:00.000Z'),
    newId: () => '00000000-0000-4000-8000-000000000042',
  });
  detector.start();
  return { app, detector, saved, report, tracking };
};

const replay = () => {
  for (const frame of fixture.frames) {
    const p = projectFrame(JSON.stringify(frame));
    if (p.kind === 'messages')
      fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'messages', messages: p.messages });
  }
};

afterEach(() => {
  document.body.innerHTML = '';
});

describe('endstep.cc tracking (bridge → detector → tracker → local history)', () => {
  it('saves the recorded Bo3 as one schema-valid match from the viewer’s seat', async () => {
    const { saved, report, tracking } = setup();
    replay();
    await flush();
    expect(saved).toHaveLength(1);
    const [match] = saved;
    expect(MatchSchema.parse(match)).toEqual(match);
    expect(match).toMatchObject({ id: '00000000-0000-4000-8000-000000000042', result: 'loss' });
    expect(match?.games.map((g) => g.onThePlay)).toEqual([false, true]);
    expect(report).not.toHaveBeenCalled();
    tracking.dispose();
  });

  it('shows the game in progress to the overlay while it is being played', () => {
    const { tracking } = setup();
    const seen: unknown[] = [];
    tracking.game.subscribe((g) => seen.push(g));
    fromTap({
      source: BRIDGE_SOURCE,
      version: 1,
      kind: 'messages',
      messages: [{ kind: 'game-started', firstSeat: '1' }],
    });
    fromTap({
      source: BRIDGE_SOURCE,
      version: 1,
      kind: 'messages',
      messages: [{ kind: 'card-public', seat: '1', card: 'Opt' }],
    });
    expect(tracking.game.current).toEqual({
      format: 'other',
      gameNumber: 1,
      onThePlay: false,
      phase: 'playing',
      opponentCards: ['Opt'],
    });
    expect(seen.at(0)).toBeNull();
  });

  it('ignores forged or foreign messages: other sources, other origins, unknown keys, wrong shapes', () => {
    const { tracking } = setup();
    const valid = {
      source: BRIDGE_SOURCE,
      version: 1,
      kind: 'messages',
      messages: [{ kind: 'game-started', firstSeat: '0' }],
    };
    fromTap(valid, null);
    fromTap(valid, window, 'https://evil.example');
    fromTap({ ...valid, token: 'x' });
    fromTap({ ...valid, messages: [{ kind: 'game-started', firstSeat: '0', playerName: 'Somebody' }] });
    fromTap({ source: 'someone-else', kind: 'messages', messages: [] });
    fromTap('plain string');
    expect(tracking.game.current).toBeNull();
  });

  it('unsupported protocol: tracking stops, one diagnostic line, nothing saved, no console noise', async () => {
    const { saved, report, tracking } = setup();
    const error = vi.spyOn(console, 'error');
    fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'unsupported-protocol' });
    fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'unsupported-protocol' });
    replay();
    await flush();
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith('warn', 'tap.protocol-unsupported', expect.any(String));
    expect(saved).toEqual([]);
    expect(tracking.game.current).toBeNull();
    expect(error).not.toHaveBeenCalled();
  });

  it('leaving the game screen after a finished game saves the match; a failed save is reported', async () => {
    const { app, saved, detector } = setup();
    const msg = (messages: unknown[]) =>
      fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'messages', messages });
    msg([{ kind: 'game-started', firstSeat: '0' }]);
    msg([{ kind: 'game-outcome', winnerSeat: '0' }]);
    msg([{ kind: 'game-started', firstSeat: '1' }]);
    app.querySelector('[data-testid="game-root"]')?.remove();
    await flush();
    expect(detector.current.kind).toBe('idle');
    expect(saved).toMatchObject([{ result: 'win', games: [{ result: 'win' }, { onThePlay: false }] }]);

    document.body.innerHTML = '';
    const failing = document.createElement('div');
    document.body.append(failing);
    failing.insertAdjacentHTML('beforeend', GAME_HTML);
    const report = vi.fn();
    const d2 = new MatchDetector(document, undefined, { schedule: (cb) => queueMicrotask(cb) });
    createEndstepTracking({
      win: window,
      detector: d2,
      saveMatch: () => Promise.reject(new Error('quota')),
      report,
    });
    d2.start();
    msg([
      {
        kind: 'score',
        gameNumber: 1,
        gamesPerMatch: 1,
        winsBySeat: [0, 0],
        isMatchOver: false,
        active: true,
        turnNumber: 0,
        activeSeat: null,
      },
    ]);
    msg([{ kind: 'game-started', firstSeat: '0' }]);
    msg([{ kind: 'game-outcome', winnerSeat: '1' }]);
    await flush();
    expect(report).toHaveBeenCalledWith('error', 'match.save-failed', expect.any(String));
  });

  it('after a saved match asks for the opponent archetype; confirm, skip or a new game close it', async () => {
    const app = document.createElement('div');
    document.body.append(app);
    app.insertAdjacentHTML('beforeend', GAME_HTML);
    const detector = new MatchDetector(document, undefined, { schedule: (cb) => queueMicrotask(cb) });
    const setArchetype = vi.fn(async () => undefined);
    const tracking = createEndstepTracking({
      win: window,
      detector,
      saveMatch: async () => undefined,
      setArchetype,
      report: vi.fn(),
    });
    detector.start();
    const msg = (messages: unknown[]) =>
      fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'messages', messages });
    const bo1 = () => {
      msg([
        {
          kind: 'score',
          gameNumber: 1,
          gamesPerMatch: 1,
          winsBySeat: [0, 0],
          isMatchOver: false,
          active: true,
          turnNumber: 0,
          activeSeat: null,
        },
      ]);
      msg([{ kind: 'game-started', firstSeat: '0' }]);
      msg([{ kind: 'card-public', seat: '1', card: 'Thoughtcast' }]);
      msg([{ kind: 'game-outcome', winnerSeat: '1' }]);
    };
    bo1();
    await flush();
    const pending = tracking.confirmation.current;
    expect(pending).toMatchObject({ opponentCards: ['Thoughtcast'] });
    await tracking.confirm('pauper-affinity');
    expect(setArchetype).toHaveBeenCalledWith(pending?.matchId, 'pauper-affinity');
    expect(tracking.confirmation.current).toBeNull();

    bo1();
    await flush();
    expect(tracking.confirmation.current).not.toBeNull();
    tracking.dismiss();
    expect(tracking.confirmation.current).toBeNull();

    bo1();
    await flush();
    msg([{ kind: 'game-started', firstSeat: '1' }]); // next match starts: the question expires
    expect(tracking.confirmation.current).toBeNull();
    tracking.dispose();
  });

  it('reports a failed archetype save without throwing', async () => {
    const app = document.createElement('div');
    document.body.append(app);
    app.insertAdjacentHTML('beforeend', GAME_HTML);
    const detector = new MatchDetector(document, undefined, { schedule: (cb) => queueMicrotask(cb) });
    const report = vi.fn();
    const tracking = createEndstepTracking({
      win: window,
      detector,
      saveMatch: async () => undefined,
      setArchetype: () => Promise.reject(new Error('x')),
      report,
    });
    detector.start();
    fromTap({
      source: BRIDGE_SOURCE,
      version: 1,
      kind: 'messages',
      messages: [
        {
          kind: 'score',
          gameNumber: 1,
          gamesPerMatch: 1,
          winsBySeat: [0, 0],
          isMatchOver: false,
          active: true,
          turnNumber: 0,
          activeSeat: null,
        },
      ],
    });
    fromTap({
      source: BRIDGE_SOURCE,
      version: 1,
      kind: 'messages',
      messages: [{ kind: 'game-started', firstSeat: '0' }],
    });
    fromTap({
      source: BRIDGE_SOURCE,
      version: 1,
      kind: 'messages',
      messages: [{ kind: 'game-outcome', winnerSeat: '0' }],
    });
    await flush();
    await tracking.confirm('pauper-affinity');
    expect(report).toHaveBeenCalledWith('error', 'match.archetype-failed', expect.any(String));
  });
});

describe('exact draw odds: library store (ADR-0016)', () => {
  const odds = JSON.parse(
    readFileSync(resolve('../../packages/shared/src/endstep/fixtures/game-stream-draw-odds.json'), 'utf8'),
  ) as { frames: unknown[]; deck: Array<{ name: string; count: number }> };

  const setupWithDeck = (activeDeck: () => Promise<Array<{ name: string; count: number }> | null>) => {
    const app = document.createElement('div');
    document.body.append(app);
    app.insertAdjacentHTML('beforeend', GAME_HTML);
    const detector = new MatchDetector(document, undefined, { schedule: (cb) => queueMicrotask(cb) });
    let deckChanged: () => void = () => undefined;
    const unwatch = vi.fn();
    const tracking = createEndstepTracking({
      win: window,
      detector,
      saveMatch: async () => undefined,
      report: vi.fn(),
      activeDeck,
      onActiveDeckChange: (callback) => {
        deckChanged = callback;
        return unwatch;
      },
    });
    detector.start();
    return { tracking, changeDeck: () => deckChanged(), unwatch };
  };

  const replayOdds = () => {
    for (const frame of odds.frames) {
      const p = projectFrame(JSON.stringify(frame));
      if (p.kind === 'messages')
        fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'messages', messages: p.messages });
    }
  };

  it('publishes the exact library for the active deck, and follows deck changes', async () => {
    let deck: Array<{ name: string; count: number }> | null = odds.deck;
    const { tracking, changeDeck, unwatch } = setupWithDeck(async () => deck);
    await flush();
    replayOdds();
    await flush();
    const view = tracking.library.current;
    expect(view.status).toBe('exact');
    if (view.status === 'exact') expect(view.librarySize).toBe(53);
    deck = null;
    changeDeck();
    await flush();
    expect(tracking.library.current).toEqual({ status: 'unavailable', reason: 'no-deck' });
    tracking.dispose();
    expect(unwatch).toHaveBeenCalledOnce();
  });

  it('treats an unreadable active deck as no deck (no odds, never a guess)', async () => {
    const { tracking } = setupWithDeck(() => Promise.reject(new Error('background restarting')));
    replayOdds();
    await flush();
    expect(tracking.library.current).toEqual({ status: 'unavailable', reason: 'no-deck' });
    tracking.dispose();
  });
});

describe('saved decks from the game client (ADR-0022)', () => {
  const deck = {
    id: 'es-1',
    name: 'Izzet Prowess',
    format: 'modern',
    folder: 'Tournament',
    mainboard: [{ name: 'Lightning Bolt', count: 4 }],
    sideboard: [],
  };
  const setupSync = (sync: (decks: readonly unknown[]) => Promise<unknown>) => {
    const report = vi.fn();
    const tracking = createEndstepTracking({
      win: window,
      detector: new MatchDetector(document, undefined, { schedule: (cb) => queueMicrotask(cb) }),
      saveMatch: async () => undefined,
      syncDeckLibrary: sync,
      report,
    });
    return { report, tracking };
  };

  it('passes a valid deck-library message to the background, and nothing else', async () => {
    const sync = vi.fn(async () => undefined);
    const { tracking } = setupSync(sync);
    fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'deck-library', decks: [deck] });
    // Forged or over-sharing messages are dropped whole: an owner, a token, a foreign origin.
    fromTap({
      source: BRIDGE_SOURCE,
      version: 1,
      kind: 'deck-library',
      decks: [{ ...deck, ownerId: 'u-1' }],
    });
    fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'deck-library', decks: [deck], token: 'x' });
    fromTap(
      { source: BRIDGE_SOURCE, version: 1, kind: 'deck-library', decks: [deck] },
      window,
      'https://evil.example',
    );
    fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'deck-library', decks: [] });
    await flush();
    expect(sync).toHaveBeenCalledTimes(1);
    expect(sync).toHaveBeenCalledWith([deck]);
    tracking.dispose();
  });

  it('a failed sync is one diagnostic line, never an error in the page', async () => {
    const { report, tracking } = setupSync(() => Promise.reject(new Error('background restarting')));
    fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'deck-library', decks: [deck] });
    await flush();
    expect(report).toHaveBeenCalledWith('warn', 'decks.sync-failed', expect.any(String));
    tracking.dispose();
  });
});
