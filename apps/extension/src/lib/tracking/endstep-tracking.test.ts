import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type Match, type MatchDraft, MatchSchema } from '@taplens/shared';
import { BRIDGE_SOURCE } from '@taplens/shared/endstep/bridge';
import { projectFrame } from '@taplens/shared/endstep/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MatchDetector } from '../detection/match-detector';
import {
  createEndstepTracking,
  DRAFT_EVERY_MS,
  DRAFT_WAIT_MS,
  type DraftHandle,
  type EndstepTrackingDeps,
  SELECTED_DECK_TTL_MS,
} from './endstep-tracking';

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

/** The tap of this page says it reports the viewer's own actions (ADR-0060). */
const tapReady = () => fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'tap-ready' });
/** The viewer sent a game action from this page. */
const acted = () =>
  fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'messages', messages: [{ kind: 'viewer-acted' }] });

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

  it('greets the tap when it starts, so a tap already in the page says what it reports', () => {
    const posted = vi.spyOn(window, 'postMessage');
    const { tracking } = setup();
    expect(posted).toHaveBeenCalledWith(
      { source: BRIDGE_SOURCE, version: 1, kind: 'hello' },
      window.location.origin,
    );
    tracking.dispose();
    posted.mockRestore();
  });

  it('saves a match only in the tab that plays it: one shown in another open tab is not saved (ADR-0060)', async () => {
    // Regression: the client sends each match to every open tab of the account; both tabs saved it.
    const watching = setup();
    tapReady();
    replay();
    await flush();
    expect(watching.saved).toEqual([]);
    expect(watching.tracking.confirmation.current).toBeNull();
    expect(watching.report).toHaveBeenCalledWith('info', 'match.played-elsewhere', expect.any(String));
    watching.tracking.dispose();
    document.body.innerHTML = '';

    const playing = setup();
    tapReady();
    acted();
    replay();
    await flush();
    expect(playing.saved).toHaveLength(1);
    expect(playing.report).not.toHaveBeenCalled();
    playing.tracking.dispose();
  });

  it('asks for an action of the viewer again for each match', async () => {
    const { saved, report, tracking } = setup();
    tapReady();
    acted();
    replay();
    await flush();
    expect(saved).toHaveLength(1);
    replay(); // the next match, shown here but never played here
    await flush();
    expect(saved).toHaveLength(1);
    expect(report).toHaveBeenCalledWith('info', 'match.played-elsewhere', expect.any(String));
    tracking.dispose();
  });

  it('saves as before behind an older tap that never reports actions (a page open across an update)', async () => {
    const { saved, tracking } = setup();
    replay();
    await flush();
    expect(saved).toHaveLength(1);
    tracking.dispose();
  });

  it('saves a practice match against a bot with its flag, from the client’s match details (ADR-0060)', async () => {
    const { saved, tracking } = setup();
    fromTap({
      source: BRIDGE_SOURCE,
      version: 1,
      kind: 'messages',
      messages: [{ kind: 'match-players', vsBot: true }],
    });
    replay();
    await flush();
    expect(saved).toHaveLength(1);
    expect(saved[0]?.vsBot).toBe(true);
    expect(MatchSchema.parse(saved[0])).toEqual(saved[0]);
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
      matchId: '00000000-0000-4000-8000-000000000042',
      format: 'other',
      gameNumber: 1,
      onThePlay: false,
      phase: 'playing',
      opponentCards: ['Opt'],
      ownCards: [],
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
    // A refused message never opens the door to the others of an envelope that is itself off-contract.
    const mixed = [{ kind: 'nope' }, { kind: 'game-started', firstSeat: '0' }];
    fromTap({ ...valid, version: 2, messages: mixed });
    fromTap({ ...valid, token: 'x', messages: mixed });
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
    await expect(tracking.confirm('pauper-affinity')).resolves.toBe(true); // saved
    expect(setArchetype).toHaveBeenCalledWith(pending?.matchId, 'pauper-affinity');
    await expect(tracking.confirm('pauper-affinity')).resolves.toBe(false); // nothing pending anymore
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

  it('saves the archetype the player set during the match with it, without confirming (no telemetry)', async () => {
    const app = document.createElement('div');
    document.body.append(app);
    app.insertAdjacentHTML('beforeend', GAME_HTML);
    const detector = new MatchDetector(document, undefined, { schedule: (cb) => queueMicrotask(cb) });
    const saved: Match[] = [];
    const setArchetype = vi.fn(async () => undefined);
    const tracking = createEndstepTracking({
      win: window,
      detector,
      saveMatch: async (match) => {
        saved.push(match);
      },
      setArchetype,
      report: vi.fn(),
    });
    detector.start();
    const msg = (messages: unknown[]) =>
      fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'messages', messages });
    const bo1 = (during: () => void = () => undefined) => {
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
      during();
      msg([{ kind: 'card-public', seat: '1', card: 'Thoughtcast' }]);
      msg([{ kind: 'game-outcome', winnerSeat: '1' }]);
    };

    bo1(() => tracking.choose('pauper-affinity'));
    await flush();
    tracking.dismiss(); // the post-match question skipped: the choice is kept anyway
    expect(saved.at(-1)?.opponentArchetypeId).toBe('pauper-affinity');
    expect(MatchSchema.parse(saved.at(-1))).toEqual(saved.at(-1));
    expect(setArchetype).not.toHaveBeenCalled(); // only confirm sends telemetry

    bo1(); // the next match: the last one's choice does not carry over
    await flush();
    expect(saved.at(-1)?.opponentArchetypeId).toBeUndefined();

    bo1(() => {
      tracking.choose('pauper-affinity');
      tracking.choose(null); // back to the estimate
    });
    await flush();
    expect(saved.at(-1)?.opponentArchetypeId).toBeUndefined();

    bo1(() => tracking.choose('x'.repeat(81))); // not an archetype id: ignored
    await flush();
    expect(saved).toHaveLength(4);
    expect(saved.at(-1)?.opponentArchetypeId).toBeUndefined();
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
    await expect(tracking.confirm('pauper-affinity')).resolves.toBe(false); // not saved: no "Saved" notice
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
      activeDeck: async () => {
        const mainboard = await activeDeck();
        return mainboard
          ? {
              id: '00000000-0000-4000-8000-0000000000dd',
              name: 'Test deck',
              format: 'modern' as const,
              mainboard,
            }
          : null;
      },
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

  it('publishes the library odds for the active deck, and follows deck changes', async () => {
    let deck: Array<{ name: string; count: number }> | null = odds.deck;
    const { tracking, changeDeck, unwatch } = setupWithDeck(async () => deck);
    await flush();
    replayOdds();
    await flush();
    const view = tracking.library.current;
    // The recorded game has a London mulligan bottom: odds stay, marked approximate (ADR-0028).
    expect(view.status).toBe('approximate');
    if (view.status === 'approximate') expect(view.librarySize).toBe(53);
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

describe('deck list from the game client (ADR-0026)', () => {
  const entry = {
    id: '00000000-0000-4000-8000-0000000000a1',
    name: 'Goblins',
    format: 'premodern',
    folder: null,
    cardCount: 75,
  };

  it('asks the background which decks to read, then asks the tap to read them', async () => {
    const indexDecks = vi.fn(async () => [entry.id]);
    const posted = vi.spyOn(window, 'postMessage');
    const tracking = createEndstepTracking({
      win: window,
      detector: new MatchDetector(document, undefined, { schedule: (cb) => queueMicrotask(cb) }),
      saveMatch: async () => undefined,
      indexDecks,
      report: vi.fn(),
    });
    fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'deck-index', decks: [entry] });
    fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'deck-index', decks: [{ ...entry, id: 'x' }] });
    await flush();
    expect(indexDecks).toHaveBeenCalledExactlyOnceWith([entry]);
    expect(posted).toHaveBeenCalledWith(
      { source: BRIDGE_SOURCE, version: 1, kind: 'read-decks', ids: [entry.id] },
      window.location.origin,
    );
    posted.mockRestore();
    tracking.dispose();
  });

  it('nothing to read: nothing asked; a failure is one diagnostic line', async () => {
    const posted = vi.spyOn(window, 'postMessage');
    const report = vi.fn();
    let answer: () => Promise<string[]> = async () => [];
    const tracking = createEndstepTracking({
      win: window,
      detector: new MatchDetector(document, undefined, { schedule: (cb) => queueMicrotask(cb) }),
      saveMatch: async () => undefined,
      indexDecks: () => answer(),
      report,
    });
    fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'deck-index', decks: [entry] });
    await flush();
    // Only the greeting to the tap (ADR-0060): no deck read asked.
    expect(posted).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'read-decks' }),
      expect.anything(),
    );
    answer = () => Promise.reject(new Error('background restarting'));
    fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'deck-index', decks: [entry] });
    await flush();
    expect(report).toHaveBeenCalledWith('warn', 'decks.index-failed', expect.any(String));
    posted.mockRestore();
    tracking.dispose();
  });
});

describe('spectator mode (a watched match is shown, never recorded)', () => {
  type Frame = { type: string; payload?: Record<string, unknown> };
  /** The recorded Bo3 as a spectator receives it: both hands only as hidden placeholders. */
  const spectatedFrames = fixture.frames.map((frame) => {
    const f = frame as Frame;
    if ((f.type !== 'GAME_STATE' && f.type !== 'GAME_OVER') || !Array.isArray(f.payload?.players)) return f;
    return {
      ...f,
      payload: {
        ...f.payload,
        players: (f.payload.players as Array<{ handSize: number }>).map((p) => ({
          ...p,
          hand: Array.from({ length: p.handSize }, () => ({ name: 'Hidden card', faceDown: true })),
        })),
      },
    };
  });
  const replayFrames = (frames: readonly unknown[]) => {
    for (const frame of frames) {
      const p = projectFrame(JSON.stringify(frame));
      if (p.kind === 'messages')
        fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'messages', messages: p.messages });
    }
  };
  const spectate = () => {
    const app = document.createElement('div');
    document.body.append(app);
    app.insertAdjacentHTML('beforeend', GAME_HTML);
    return app;
  };
  const compose = (deps: Partial<Parameters<typeof createEndstepTracking>[0]> = {}) => {
    const detector = new MatchDetector(document, undefined, { schedule: (cb) => queueMicrotask(cb) });
    const saveMatch = vi.fn(async () => undefined);
    const syncDeckLibrary = vi.fn(async () => undefined);
    const setArchetype = vi.fn(async () => undefined);
    const report = vi.fn();
    const tracking = createEndstepTracking({
      win: window,
      detector,
      saveMatch,
      syncDeckLibrary,
      setArchetype,
      report,
      ...deps,
    });
    detector.start();
    return { detector, saveMatch, syncDeckLibrary, setArchetype, report, tracking };
  };

  it('the page’s spectator flag: a whole Bo3 is never saved, the overlay shows public cards only', async () => {
    const app = spectate();
    app.querySelector('[data-testid="game-root"]')?.setAttribute('data-spectate', 'true');
    const { saveMatch, setArchetype, report, tracking } = compose();
    const firstOutcome = fixture.frames.findIndex((f) => (f as Frame).payload?.type === 'GAME_OUTCOME');
    replayFrames(fixture.frames.slice(0, firstOutcome));
    await flush();
    expect(tracking.game.current).toBeNull();
    expect(tracking.spectator.current).toEqual({
      gameNumber: 1,
      phase: 'playing',
      seats: [{ seat: '1', cards: ['Mountain', 'Goblin Guide'] }],
    });
    expect(tracking.library.current).toEqual({ status: 'unavailable', reason: 'waiting' });

    replayFrames(fixture.frames.slice(firstOutcome));
    expect(tracking.spectator.current).toEqual({ gameNumber: 2, phase: 'waiting', seats: [] });
    app.querySelector('[data-testid="game-root"]')?.remove(); // the viewer leaves the game screen
    await flush();
    expect(saveMatch).not.toHaveBeenCalled();
    expect(tracking.confirmation.current).toBeNull();
    await tracking.confirm('modern-burn'); // nothing pending: no archetype, hence no telemetry
    expect(setArchetype).not.toHaveBeenCalled();
    expect(tracking.spectator.current).toBeNull();
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith('info', 'tracking.spectator', expect.any(String));
    tracking.dispose();
  });

  it('the stream alone (every hand hidden) is enough, even when the page shows an own board', async () => {
    const app = spectate(); // data-spectate="false", own board on seat 0
    const { saveMatch, tracking } = compose();
    replayFrames(spectatedFrames);
    app.querySelector('[data-testid="game-root"]')?.remove();
    await flush();
    expect(saveMatch).not.toHaveBeenCalled();
    expect(tracking.game.current).toBeNull();
    tracking.dispose();
  });

  it('a session that emitted a completed match while spectating is still dropped (second lock)', async () => {
    const app = spectate();
    app.querySelector('[data-testid="game-root"]')?.setAttribute('data-spectate', 'true');
    const { saveMatch, tracking } = compose();
    await flush();
    // Even a forged game-over sequence for "seat 0" cannot reach storage.
    fromTap({
      source: BRIDGE_SOURCE,
      version: 1,
      kind: 'messages',
      messages: [
        { kind: 'game-started', firstSeat: '0' },
        { kind: 'game-outcome', winnerSeat: '0' },
        { kind: 'game-started', firstSeat: '0' },
        { kind: 'game-outcome', winnerSeat: '0' },
      ],
    });
    await flush();
    expect(saveMatch).not.toHaveBeenCalled();
    tracking.dispose();
  });

  it('no saved-decks sync while spectating; it resumes on the next game screen as a player', async () => {
    const app = spectate();
    const root = app.querySelector('[data-testid="game-root"]');
    root?.setAttribute('data-spectate', 'true');
    const { saveMatch, syncDeckLibrary, tracking } = compose();
    await flush();
    const deck = {
      id: 'es-1',
      name: 'Somebody’s deck',
      format: 'modern',
      folder: '',
      mainboard: [{ name: 'Lightning Bolt', count: 4 }],
      sideboard: [],
    };
    fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'deck-library', decks: [deck] });
    await flush();
    expect(syncDeckLibrary).not.toHaveBeenCalled();

    root?.remove(); // leaves the watched game…
    await flush();
    const next = spectate(); // …and plays one: tracked as usual
    expect(next.querySelector('[data-spectate="false"]')).not.toBeNull();
    await flush();
    replayFrames(fixture.frames);
    await flush(); // the detector finds the new game screen and its seat
    next.querySelector('[data-testid="game-root"]')?.remove();
    await flush();
    expect(saveMatch).toHaveBeenCalledTimes(1);
    tracking.dispose();
  });
});

describe('the player’s own deck (ADR-0025): client list, popup deck, live recognition', () => {
  const msg = (...messages: unknown[]) =>
    fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'messages', messages });
  const resolved = {
    deckId: '00000000-0000-4000-8000-0000000000aa',
    name: 'Azorius Ephemerate',
    format: 'pauper' as const,
    badge: { kind: 'revision' as const, added: 2, removed: 2 },
    link: 'variant' as const,
    revisionId: '00000000-0000-4000-8000-0000000000ab',
    mainboard: [{ name: 'Ephemerate', count: 4 }],
  };
  const own = (cards: Array<[number, string]>) => ({
    kind: 'own-cards',
    seat: '0',
    librarySize: 50,
    handSize: cards.length,
    complete: true,
    cards: cards.map(([id, name]) => ({ id, name, zone: 'hand' })),
  });
  const build = (deps: Partial<Parameters<typeof createEndstepTracking>[0]> = {}) => {
    const app = document.createElement('div');
    document.body.append(app);
    app.insertAdjacentHTML('beforeend', GAME_HTML);
    const detector = new MatchDetector(document, undefined, { schedule: (cb) => queueMicrotask(cb) });
    const saved: Match[] = [];
    const report = vi.fn();
    const tracking = createEndstepTracking({
      win: window,
      detector,
      saveMatch: async (m) => {
        saved.push(m);
      },
      report,
      now: () => new Date('2026-12-15T12:00:00.000Z'),
      newId: () => '00000000-0000-4000-8000-000000000042',
      ...deps,
    });
    detector.start();
    return { tracking, saved, report };
  };

  it('sends the client’s list to the background once, links the match and shows the deck', async () => {
    const captureDeck = vi.fn(async () => resolved);
    const { tracking, saved } = build({ captureDeck });
    await flush();
    msg(
      { kind: 'match-format', format: 'pauper' },
      {
        kind: 'own-decklist',
        mainboard: [
          { name: 'Ephemerate', count: 4 },
          { name: 'Island', count: 56 },
        ],
      },
      {
        kind: 'score',
        gameNumber: 1,
        gamesPerMatch: 1,
        winsBySeat: [0, 0],
        isMatchOver: false,
        active: true,
        turnNumber: 0,
        activeSeat: '0',
      },
      { kind: 'game-started', firstSeat: '0' },
    );
    msg(own([[1, 'Ephemerate']]));
    await flush();
    expect(captureDeck).toHaveBeenCalledTimes(1);
    expect(captureDeck).toHaveBeenCalledWith({
      format: 'pauper',
      mainboard: [
        { name: 'Ephemerate', count: 4 },
        { name: 'Island', count: 56 },
      ],
      sideboard: [],
    });
    expect(tracking.deck.current).toMatchObject({
      source: 'client',
      deckId: resolved.deckId,
      name: 'Azorius Ephemerate',
      badge: { kind: 'revision', added: 2, removed: 2 },
    });
    msg({ kind: 'game-outcome', winnerSeat: '0' });
    await flush();
    expect(saved[0]).toMatchObject({
      deckId: resolved.deckId,
      deckLink: 'variant',
      deckRevisionId: resolved.revisionId,
    });
    tracking.dispose();
  });

  it('a failed capture is one diagnostic line; the list still drives the column, unnamed', async () => {
    const { tracking, report } = build({
      captureDeck: () => Promise.reject(new Error('background restarting')),
    });
    await flush();
    msg(
      { kind: 'own-decklist', mainboard: [{ name: 'Ephemerate', count: 4 }] },
      { kind: 'game-started', firstSeat: '0' },
    );
    await flush();
    expect(report).toHaveBeenCalledWith('warn', 'decks.capture-failed', expect.any(String));
    expect(tracking.deck.current).toMatchObject({ source: 'client', deckId: null, name: null });
    tracking.dispose();
  });

  it('the popup deck, then live recognition from the cards seen, when the client shows no list', async () => {
    let picked: {
      id: string;
      name: string;
      format: 'pauper';
      mainboard: Array<{ name: string; count: number }>;
    } | null = {
      id: '00000000-0000-4000-8000-0000000000cc',
      name: 'Picked',
      format: 'pauper',
      mainboard: [{ name: 'Island', count: 60 }],
    };
    let changed: () => void = () => undefined;
    const recognizeDeck = vi.fn(async () => ({ ...resolved, badge: { kind: 'exact' as const } }));
    const { tracking } = build({
      activeDeck: async () => picked,
      onActiveDeckChange: (cb) => {
        changed = cb;
        return () => undefined;
      },
      recognizeDeck,
    });
    await flush();
    msg({ kind: 'game-started', firstSeat: '0' });
    await flush();
    expect(tracking.deck.current).toMatchObject({ source: 'active', name: 'Picked' });
    picked = null;
    changed();
    await flush();
    expect(tracking.deck.current).toBeNull();
    msg(
      own([
        [1, 'Ephemerate'],
        [2, 'Mulldrifter'],
        [3, 'Augur of Bolas'],
        [4, 'Archaeomancer'],
      ]),
    );
    await flush();
    expect(recognizeDeck).not.toHaveBeenCalled(); // too little evidence yet
    msg(
      own([
        [1, 'Ephemerate'],
        [2, 'Mulldrifter'],
        [3, 'Augur of Bolas'],
        [4, 'Archaeomancer'],
        [5, 'Counterspell'],
      ]),
    );
    await flush();
    expect(recognizeDeck).toHaveBeenCalledTimes(1);
    expect(tracking.deck.current).toMatchObject({ source: 'recognized', name: 'Azorius Ephemerate' });
    msg(
      own([
        [1, 'Ephemerate'],
        [2, 'Mulldrifter'],
        [3, 'Augur of Bolas'],
        [4, 'Archaeomancer'],
        [5, 'Counterspell'],
        [6, 'Preordain'],
      ]),
    );
    await flush();
    expect(recognizeDeck).toHaveBeenCalledTimes(1); // asked again only after more new names
    tracking.dispose();
  });

  it('a failing live recognition leaves the cards-seen fallback', async () => {
    const recognizeDeck = vi.fn(() => Promise.reject(new Error('gone')));
    const { tracking } = build({ recognizeDeck });
    await flush();
    msg({ kind: 'game-started', firstSeat: '0' });
    msg(
      own([
        [1, 'A'],
        [2, 'B'],
        [3, 'C'],
        [4, 'D'],
        [5, 'E'],
      ]),
    );
    await flush();
    expect(recognizeDeck).toHaveBeenCalled();
    expect(tracking.deck.current).toBeNull();
    expect(tracking.game.current?.ownCards).toHaveLength(5);
    tracking.dispose();
  });

  it('never captures while spectating', async () => {
    const captureDeck = vi.fn(async () => resolved);
    const { tracking } = build({ captureDeck });
    await flush();
    msg(
      { kind: 'spectator', reason: 'flag' },
      { kind: 'own-decklist', mainboard: [{ name: 'Ephemerate', count: 4 }] },
    );
    await flush();
    expect(captureDeck).not.toHaveBeenCalled();
    expect(tracking.deck.current).toBeNull();
    tracking.dispose();
  });

  it('plays the client list with the deck the player selected, while recent (ADR-0030)', async () => {
    const PICKED = '00000000-0000-4000-8000-0000000000bb';
    let clock = Date.parse('2026-12-15T12:00:00.000Z');
    const captureDeck = vi.fn(async () => resolved);
    const { tracking } = build({ captureDeck, now: () => new Date(clock) });
    await flush();
    fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'deck-selected', id: 'not-an-id' }); // dropped
    fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'deck-selected', id: PICKED });
    clock += 30 * 60_000; // queued for half an hour
    msg(
      { kind: 'own-decklist', mainboard: [{ name: 'Ephemerate', count: 4 }] },
      { kind: 'game-started', firstSeat: '0' },
    );
    await flush();
    expect(captureDeck).toHaveBeenLastCalledWith({
      format: 'other',
      mainboard: [{ name: 'Ephemerate', count: 4 }],
      sideboard: [],
      externalId: PICKED,
    });

    // The next match long after the pick: the list alone decides.
    clock += SELECTED_DECK_TTL_MS;
    msg({ kind: 'own-decklist', mainboard: [{ name: 'Ephemerate', count: 3 }] });
    await flush();
    expect(captureDeck).toHaveBeenCalledTimes(2);
    expect(captureDeck).toHaveBeenLastCalledWith({
      format: 'other',
      mainboard: [{ name: 'Ephemerate', count: 3 }],
      sideboard: [],
    });
    tracking.dispose();
  });
});

describe('sideboarding between games (ADR-0025, ADR-0047)', () => {
  const msg = (...messages: unknown[]) =>
    fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'messages', messages });
  const score = (gameNumber: number, winsBySeat: [number, number]) => ({
    kind: 'score',
    gameNumber,
    gamesPerMatch: 3,
    winsBySeat,
    isMatchOver: false,
    active: true,
    turnNumber: 0,
    activeSeat: '0',
  });
  const MAIN = [
    { name: 'Lava Spike', count: 4 },
    { name: 'Mountain', count: 2 },
  ];
  const OPTIONS = [
    ...Array(4).fill('Lava Spike'),
    'Mountain',
    'Mountain',
    ...Array(3).fill('Kor Firewalker'),
  ];

  it('plays game 2 with the submitted deck, saves the swaps, and starts the next match on its own list', async () => {
    const { saved, report, tracking } = setup();
    msg({ kind: 'own-decklist', mainboard: MAIN }, score(1, [0, 0]), {
      kind: 'game-started',
      firstSeat: '0',
    });
    await flush();
    expect(tracking.deck.current).toMatchObject({ source: 'client', mainboard: MAIN });
    msg({ kind: 'game-outcome', winnerSeat: '1' });

    // The prompt comes with a message the bridge refuses: only that one is dropped (and logged).
    msg(
      score(2, [0, 1]),
      { kind: 'own-cards', seat: '0', extra: true },
      {
        kind: 'sideboarding',
        options: OPTIONS,
        mainCount: 6,
      },
    );
    expect(report).toHaveBeenCalledWith('warn', 'tap.rejected', 'own-cards');
    expect(tracking.game.current).toMatchObject({ phase: 'between', gameNumber: 2 });
    // −2 Lava Spike, +2 Kor Firewalker: every position but 0 and 1, plus 6 and 7.
    msg({ kind: 'sideboard-submitted', kept: [2, 3, 4, 5, 6, 7] });
    msg({ kind: 'game-started', firstSeat: '1' });
    const sided = [
      { name: 'Lava Spike', count: 2 },
      { name: 'Mountain', count: 2 },
      { name: 'Kor Firewalker', count: 2 },
    ];
    expect(tracking.game.current).toMatchObject({
      phase: 'playing',
      gameNumber: 2,
      swaps: {
        game: 2,
        in: [{ name: 'Kor Firewalker', count: 2 }],
        out: [{ name: 'Lava Spike', count: 2 }],
      },
    });
    expect(tracking.deck.current).toMatchObject({ source: 'client', mainboard: sided });

    msg({ kind: 'game-outcome', winnerSeat: '1' });
    await flush();
    expect(saved).toHaveLength(1);
    expect(saved[0]?.games[1]?.sideboardPlan).toEqual({
      in: [{ name: 'Kor Firewalker', count: 2 }],
      out: [{ name: 'Lava Spike', count: 2 }],
    });
    // Each step logged once per game, without a card or a deck.
    const steps = report.mock.calls.filter(([, code]) => String(code).startsWith('sideboard.'));
    expect(steps).toEqual([
      ['info', 'sideboard.prompt', 'game 2'],
      ['info', 'sideboard.answer', 'game 2'],
      ['info', 'sideboard.recorded', 'game 2'],
    ]);

    // The next match: game 1 is played with its own list again, never the sideboarded one.
    msg({ kind: 'own-decklist', mainboard: MAIN }, score(1, [0, 0]), {
      kind: 'game-started',
      firstSeat: '0',
    });
    await flush();
    expect(tracking.game.current).toMatchObject({ phase: 'playing', gameNumber: 1 });
    expect(tracking.game.current?.swaps).toBeUndefined();
    expect(tracking.deck.current).toMatchObject({ source: 'client', mainboard: MAIN });
    tracking.dispose();
  });

  it('the reported order: an in-game DECLINE logs as unpaired, then the prompt and the real answer, for games 2 and 3', async () => {
    // Live log 2026-12-17: "sideboard.answer" 3 s before "sideboard.prompt", no "recorded". A DECLINE of an
    // in-game choice was logged as the answer, and the real answer then hid behind the once-per-match key.
    const { report, tracking } = setup();
    msg({ kind: 'own-decklist', mainboard: MAIN }, score(1, [0, 0]), {
      kind: 'game-started',
      firstSeat: '0',
    });
    msg({ kind: 'sideboard-submitted', kept: null }, { kind: 'game-outcome', winnerSeat: '1' });
    msg(score(2, [0, 1]), { kind: 'sideboarding', options: OPTIONS, mainCount: 6 });
    msg({ kind: 'sideboard-submitted', kept: [2, 3, 4, 5, 6, 7] }, { kind: 'game-started', firstSeat: '1' });
    await flush();
    expect(tracking.game.current?.swaps).toMatchObject({
      game: 2,
      in: [{ name: 'Kor Firewalker', count: 2 }],
    });
    // Game 2: an in-game DECLINE never reads as sideboarding (the prompt closed when the game began).
    msg({ kind: 'sideboard-submitted', kept: null }, { kind: 'game-outcome', winnerSeat: '0' });
    const game2 = [
      'Lava Spike',
      'Lava Spike',
      'Mountain',
      'Mountain',
      'Kor Firewalker',
      'Kor Firewalker',
      'Lava Spike',
    ];
    msg(score(3, [1, 1]), { kind: 'sideboarding', options: game2, mainCount: 6 });
    msg({ kind: 'sideboard-submitted', kept: null }, { kind: 'game-started', firstSeat: '0' });
    await flush();
    expect(tracking.game.current).toMatchObject({ gameNumber: 3, swaps: { game: 3 } });
    const steps = report.mock.calls.filter(([, code]) => String(code).startsWith('sideboard.'));
    expect(steps).toEqual([
      ['info', 'sideboard.unpaired-decline', 'unpaired-decline'],
      ['info', 'sideboard.prompt', 'game 2'],
      ['info', 'sideboard.answer', 'game 2'],
      ['info', 'sideboard.recorded', 'game 2'],
      ['info', 'sideboard.prompt', 'game 3'],
      ['info', 'sideboard.answer', 'game 3'],
      ['info', 'sideboard.recorded', 'game 3'],
    ]);
    tracking.dispose();
  });

  it('the board swapped out between games is no leaving: one match, and cards put back are no swap (ADR-0059)', async () => {
    // Reported live: 4 cards of the main deck recorded as "in". Between games the client renders its
    // waiting screen instead of the game root (same route); the detector read it as leaving, the match
    // was closed and the client deck forgotten, and game 3's prompt (game 2's list, read from a delta)
    // became game 1's list: putting the boarded-out cards back looked like bringing them in.
    const app = document.createElement('div');
    document.body.append(app);
    const detector = new MatchDetector(document, undefined, {
      schedule: (cb) => queueMicrotask(cb),
      path: () => '/game/00000000-0000-4000-8000-000000000007',
      routeCheck: () => () => undefined,
    });
    const saved: Match[] = [];
    const tracking = createEndstepTracking({
      win: window,
      detector,
      saveMatch: async (match) => {
        saved.push(match);
      },
      report: vi.fn(),
      now: () => new Date('2026-12-20T21:00:00.000Z'),
      newId: () => '00000000-0000-4000-8000-000000000043',
    });
    detector.start();
    const board = async (on: boolean) => {
      if (on) app.insertAdjacentHTML('beforeend', GAME_HTML);
      else app.querySelector('[data-testid="game-root"]')?.remove();
      detector.noteGameActivity();
      await flush();
    };
    const between = (gameNumber: number, winsBySeat: [number, number]) => ({
      ...score(gameNumber, winsBySeat),
      gamesPlayed: winsBySeat[0] + winsBySeat[1],
      active: false,
    });

    await board(true);
    msg({ kind: 'own-decklist', mainboard: MAIN }, score(1, [0, 0]), {
      kind: 'game-started',
      firstSeat: '0',
    });
    msg({ kind: 'game-outcome', winnerSeat: '1' }, between(2, [0, 1]));
    await board(false); // no prompt in the finished game's state yet: the waiting screen
    expect(detector.current.kind).toBe('in-game');
    // Game 2: −2 Lava Spike, +2 Kor Firewalker.
    msg({ kind: 'sideboarding', options: OPTIONS, mainCount: 6 });
    await board(true);
    msg({ kind: 'sideboard-submitted', kept: [2, 3, 4, 5, 6, 7] }, { kind: 'game-started', firstSeat: '1' });
    msg({ kind: 'game-outcome', winnerSeat: '0' }, between(3, [1, 1]));
    await board(false);
    // Game 3: the Lava Spikes go back in, the Firewalkers out: game 1's list again.
    const game2 = ['Lava Spike', 'Lava Spike', 'Mountain', 'Mountain', 'Kor Firewalker', 'Kor Firewalker'];
    msg({
      kind: 'sideboarding',
      options: [...game2, 'Lava Spike', 'Lava Spike', 'Kor Firewalker'],
      mainCount: 6,
    });
    await board(true);
    msg({ kind: 'sideboard-submitted', kept: [0, 1, 2, 3, 6, 7] }, { kind: 'game-started', firstSeat: '0' });
    expect(tracking.game.current).toMatchObject({ gameNumber: 3, swaps: { game: 3, in: [], out: [] } });
    msg({ kind: 'game-outcome', winnerSeat: '0' });
    await flush();

    expect(saved).toHaveLength(1);
    expect(saved[0]?.games.map((g) => [g.number, g.result, g.sideboardPlan])).toEqual([
      [1, 'loss', undefined],
      [2, 'win', { in: [{ name: 'Kor Firewalker', count: 2 }], out: [{ name: 'Lava Spike', count: 2 }] }],
      [3, 'win', { in: [], out: [] }],
    ]);
    tracking.dispose();
    detector.stop();
  });

  it('logs an answer the tracker could not use (no prompt seen): the step that broke shows', () => {
    const { report, tracking } = setup();
    msg({ kind: 'own-decklist', mainboard: MAIN }, score(1, [0, 0]), {
      kind: 'game-started',
      firstSeat: '0',
    });
    msg({ kind: 'game-outcome', winnerSeat: '1' });
    msg({ kind: 'sideboard-submitted', kept: [2, 3, 4, 5, 6, 7] }, { kind: 'game-started', firstSeat: '1' });
    const steps = report.mock.calls.filter(([, code]) => String(code).startsWith('sideboard.'));
    expect(steps).toEqual([['info', 'sideboard.unpaired-submit', 'unpaired-submit']]);
    // Without the answer the client's list for game 2 is unknown: game 1's is still the one shown.
    expect(tracking.game.current?.swaps).toBeUndefined();
    tracking.dispose();
  });
});

describe('the match in progress outlives its page (drafts, ADR-0060)', () => {
  type Msg = Record<string, unknown>;
  const send = (...messages: Msg[]) =>
    fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'messages', messages });
  const score = (gameNumber: number, winsBySeat: number[], extra: Msg = {}): Msg => ({
    kind: 'score',
    gameNumber,
    gamesPerMatch: 3,
    winsBySeat,
    gamesPlayed: winsBySeat.reduce((t, w) => t + w, 0),
    isMatchOver: false,
    active: true,
    turnNumber: 1,
    activeSeat: '0',
    ...extra,
  });
  /** Game 1 of a Bo3 won by the viewer, Counterspell seen: the page is between games. */
  const gameOne = () => {
    send(score(1, [0, 0], { turnNumber: 0 }));
    send({ kind: 'game-started', firstSeat: '0' }, { kind: 'card-public', seat: '1', card: 'Counterspell' });
    send(
      { kind: 'game-outcome', winnerSeat: '0' },
      score(2, [1, 0], { active: false, turnNumber: null, activeSeat: null }),
    );
  };

  const start = (extra: Partial<EndstepTrackingDeps>) => {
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
      now: () => new Date('2026-12-22T21:00:00.000Z'),
      newId: () => '00000000-0000-4000-8000-0000000000a1',
      ...extra,
    });
    detector.start();
    return { saved, report, tracking };
  };

  afterEach(() => vi.useRealTimers());

  it('writes the draft of a match played here, at most every DRAFT_EVERY_MS; clears it once saved', async () => {
    vi.useFakeTimers();
    const drafts: MatchDraft[] = [];
    const clearDraft = vi.fn(async () => undefined);
    const { saved, tracking } = start({
      saveDraft: async (d) => {
        drafts.push(structuredClone(d));
      },
      clearDraft,
    });
    await vi.advanceTimersByTimeAsync(0);
    tapReady();
    acted();
    gameOne();
    expect(drafts).toEqual([]); // not yet: one write per interval
    await vi.advanceTimersByTimeAsync(DRAFT_EVERY_MS);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.session.match.games).toEqual([
      expect.objectContaining({ number: 1, result: 'win', opponentCardsSeen: ['Counterspell'] }),
    ]);
    send(score(2, [1, 0], { active: false, turnNumber: null, activeSeat: null })); // nothing new
    await vi.advanceTimersByTimeAsync(DRAFT_EVERY_MS);
    expect(drafts).toHaveLength(1);
    send({ kind: 'game-started', firstSeat: '1' }, { kind: 'game-outcome', winnerSeat: '0' });
    await vi.advanceTimersByTimeAsync(DRAFT_EVERY_MS);
    expect(saved).toHaveLength(1);
    expect(clearDraft).toHaveBeenCalled();
    expect(drafts).toHaveLength(1); // nothing written for a match already saved
    tracking.dispose();
  });

  it('never writes a draft in a tab that only shows the match (played elsewhere)', async () => {
    vi.useFakeTimers();
    const saveDraft = vi.fn(async () => undefined);
    const { tracking } = start({ saveDraft });
    tapReady();
    gameOne();
    await vi.advanceTimersByTimeAsync(DRAFT_EVERY_MS * 2);
    expect(saveDraft).not.toHaveBeenCalled();
    tracking.dispose();
  });

  const handle = (own: boolean, draft: MatchDraft): DraftHandle => ({
    key: draft.session.match.id,
    draft,
    ageMs: 3_000,
    own,
  });
  /** The draft tab 1 wrote between games, as the background would give it back. */
  const draftAfterGameOne = async (): Promise<MatchDraft> => {
    vi.useFakeTimers();
    let last: MatchDraft | null = null;
    const first = start({
      saveDraft: async (d) => {
        last = structuredClone(d);
      },
    });
    tapReady();
    acted();
    gameOne();
    await vi.advanceTimersByTimeAsync(DRAFT_EVERY_MS);
    first.tracking.dispose();
    document.body.innerHTML = '';
    vi.useRealTimers();
    if (!last) throw new Error('expected a draft');
    return last;
  };

  it('a reloaded tab continues its match: game 1 kept, saved once, as played here', async () => {
    const draft = await draftAfterGameOne();
    const claimDraft = vi.fn(async () => true);
    const releaseDraft = vi.fn(async () => undefined);
    const { saved, report, tracking } = start({
      takeDraft: async () => handle(true, draft),
      claimDraft,
      releaseDraft,
    });
    tapReady(); // the reloaded page's tap; no action of the viewer yet
    await flush();
    send(score(2, [1, 0], { turnNumber: 1, activeSeat: '1' }));
    send({ kind: 'card-public', seat: '1', card: 'Pyroblast' }, { kind: 'game-outcome', winnerSeat: '0' });
    await flush();
    expect(saved).toHaveLength(1);
    expect(saved[0]?.id).toBe(draft.session.match.id);
    expect(saved[0]?.games.map((g) => [g.number, g.opponentCardsSeen])).toEqual([
      [1, ['Counterspell']],
      [2, ['Pyroblast']],
    ]);
    expect(claimDraft).toHaveBeenCalledWith(draft.session.match.id);
    expect(releaseDraft).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith('info', 'match.resumed', 'games=1');
    tracking.dispose();
  });

  it('a closed tab’s match counts in a new tab only once claimed there (one tab wins)', async () => {
    const draft = await draftAfterGameOne();
    const { saved, tracking } = start({
      takeDraft: async () => handle(false, draft),
      claimDraft: async () => false, // another open tab claimed it first
    });
    tapReady();
    await flush();
    send(score(2, [1, 0], { turnNumber: 1, activeSeat: '1' }));
    await flush();
    send({ kind: 'game-outcome', winnerSeat: '0' });
    await flush();
    expect(saved).toEqual([]);
    tracking.dispose();
  });

  it('hands the draft back when the client shows another match: the background ends it', async () => {
    const draft = await draftAfterGameOne();
    const releaseDraft = vi.fn(async () => undefined);
    const { tracking } = start({ takeDraft: async () => handle(true, draft), releaseDraft });
    await flush();
    send(score(1, [0, 0], { turnNumber: 2 }));
    expect(releaseDraft).toHaveBeenCalledExactlyOnceWith(draft.session.match.id);
    tracking.dispose();
  });

  it('goes on without a draft when the background does not answer in DRAFT_WAIT_MS', async () => {
    vi.useFakeTimers();
    const { tracking } = start({ takeDraft: () => new Promise<DraftHandle | null>(() => undefined) });
    send(score(1, [0, 0], { turnNumber: 1 }), { kind: 'card-public', seat: '1', card: 'Opt' });
    expect(tracking.game.current).toBeNull();
    await vi.advanceTimersByTimeAsync(DRAFT_WAIT_MS);
    expect(tracking.game.current?.opponentCards).toEqual(['Opt']);
    tracking.dispose();
  });

  it('injected into an open page (an update): drops a game under way until a state comes', async () => {
    const { tracking } = start({ lateStart: true });
    send({ kind: 'card-public', seat: '1', card: 'Brainstorm' });
    send(score(1, [0, 0], { turnNumber: 4 }), { kind: 'card-public', seat: '1', card: 'Daze' });
    expect(tracking.game.current?.opponentCards).toEqual(['Daze']);
    tracking.dispose();
  });
});

describe('land types learnt in play (ADR-0062)', () => {
  it('hands what it learnt of the viewer’s own cards to the local memory, once', async () => {
    const app = document.createElement('div');
    document.body.append(app);
    app.insertAdjacentHTML('beforeend', GAME_HTML);
    const detector = new MatchDetector(document, undefined, { schedule: (cb) => queueMicrotask(cb) });
    const learnLands = vi.fn(async () => undefined);
    const tracking = createEndstepTracking({
      win: window,
      detector,
      saveMatch: async () => undefined,
      report: vi.fn(),
      learnLands,
    });
    detector.start();
    const own = (cards: Array<{ id: number; name: string; land?: boolean }>) =>
      fromTap({
        source: BRIDGE_SOURCE,
        version: 1,
        kind: 'messages',
        messages: [
          {
            kind: 'own-cards',
            seat: '0',
            librarySize: 50,
            handSize: cards.length,
            complete: true,
            cards: cards.map((c) => ({ ...c, zone: 'hand' })),
          },
        ],
      });
    own([
      { id: 1, name: 'Mountain', land: true },
      { id: 2, name: 'Lightning Bolt', land: false },
      { id: 3, name: 'Opt' },
    ]);
    own([{ id: 1, name: 'Mountain', land: true }]); // nothing new
    await flush();
    expect(learnLands).toHaveBeenCalledExactlyOnceWith([
      ['Mountain', true],
      ['Lightning Bolt', false],
    ]);
    tracking.dispose();
  });

  it('keeps the land memory for the overlay: what was stored plus what this page learns', async () => {
    const app = document.createElement('div');
    document.body.append(app);
    app.insertAdjacentHTML('beforeend', GAME_HTML);
    const detector = new MatchDetector(document, undefined, { schedule: (cb) => queueMicrotask(cb) });
    const tracking = createEndstepTracking({
      win: window,
      detector,
      saveMatch: async () => undefined,
      report: vi.fn(),
      landTypes: async () => ({ 'Urza’s Saga': true }),
    });
    detector.start();
    await flush();
    fromTap({
      source: BRIDGE_SOURCE,
      version: 1,
      kind: 'messages',
      messages: [
        {
          kind: 'own-cards',
          seat: '0',
          librarySize: 50,
          handSize: 1,
          complete: true,
          cards: [{ id: 1, name: 'Opt', zone: 'hand', land: false }],
        },
      ],
    });
    expect(tracking.lands.current).toEqual({ 'Urza’s Saga': true, Opt: false });
    tracking.dispose();
  });
});

describe('who plays: the opponent as a keyed fingerprint only (ADR-0063)', () => {
  const ID = '11111111-2222-4333-8444-555555555555';
  const send = (...messages: Record<string, unknown>[]) =>
    fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'messages', messages });
  const start = (extra: Partial<EndstepTrackingDeps> = {}) => {
    const app = document.createElement('div');
    document.body.append(app);
    app.insertAdjacentHTML('beforeend', GAME_HTML);
    const detector = new MatchDetector(document, undefined, { schedule: (cb) => queueMicrotask(cb) });
    const saved: Match[] = [];
    const drafts: unknown[] = [];
    const opponentKey = vi.fn(async (name: string) =>
      name === 'Malpelo96' ? 'AbCdEfGhIjKlMnOpQrStUv' : 'ZzZzZzZzZzZzZzZzZzZzZz',
    );
    const tracking = createEndstepTracking({
      win: window,
      detector,
      saveMatch: async (m) => {
        saved.push(m);
      },
      saveDraft: async (d) => {
        drafts.push(structuredClone(d));
      },
      report: vi.fn(),
      opponentKey,
      ...extra,
    });
    detector.start();
    return { saved, drafts, opponentKey, tracking };
  };
  const play = () => {
    send({ kind: 'match-setup', gamesPerMatch: 1 });
    send({ kind: 'game-started', firstSeat: '0' });
    send({
      kind: 'seat-names',
      names: [
        { seat: '0', name: 'Viewer' },
        { seat: '1', name: 'Malpelo96 LPO' },
      ],
    });
  };

  it('keys the opponent’s account (its in-game name may add to it), and saves the key and the match id', async () => {
    vi.useFakeTimers();
    const { saved, drafts, opponentKey, tracking } = start();
    tapReady();
    acted();
    send({
      kind: 'match-identity',
      id: ID,
      participants: [
        { name: 'Viewer', bot: false },
        { name: 'Malpelo96', bot: false },
      ],
    });
    play();
    await vi.advanceTimersByTimeAsync(DRAFT_EVERY_MS);
    expect(opponentKey).toHaveBeenCalledExactlyOnceWith('Malpelo96');
    send({ kind: 'game-outcome', winnerSeat: '0' });
    await vi.advanceTimersByTimeAsync(0);
    expect(saved[0]).toMatchObject({ endstepMatchId: ID, opponentKey: 'AbCdEfGhIjKlMnOpQrStUv' });
    // The names never reach the match, nor any draft of it.
    expect(JSON.stringify([saved, drafts])).not.toMatch(/Malpelo|Viewer/);
    expect(drafts.length).toBeGreaterThan(0);
    tracking.dispose();
    vi.useRealTimers();
  });

  it('tells the overlay the record against this opponent, and forgets it when the match ends', async () => {
    const headToHead = vi.fn(async () => ({ wins: 2, losses: 1, draws: 0, lastArchetype: 'Affinity' }));
    const { tracking } = start({ headToHead });
    send({
      kind: 'match-identity',
      id: ID,
      participants: [
        { name: 'Viewer', bot: false },
        { name: 'Malpelo96', bot: false },
      ],
    });
    play();
    await flush();
    await flush();
    expect(headToHead).toHaveBeenCalledWith('AbCdEfGhIjKlMnOpQrStUv');
    expect(tracking.rivalry.current).toEqual({ wins: 2, losses: 1, draws: 0, lastArchetype: 'Affinity' });
    send({ kind: 'game-outcome', winnerSeat: '0' });
    await flush();
    expect(tracking.rivalry.current).toBeNull();
    tracking.dispose();
  });

  it('reads the player’s own standing at the start of a ranked match, and keeps the match format’s', async () => {
    const posted = vi.spyOn(window, 'postMessage');
    const { saved, tracking } = start();
    tapReady();
    acted();
    send({ kind: 'match-format', format: 'pauper' });
    send({ kind: 'match-setup', gamesPerMatch: 1, ranked: true });
    send({
      kind: 'match-identity',
      id: ID,
      participants: [
        { name: 'Viewer', bot: false },
        { name: 'Malpelo96', bot: false },
      ],
    });
    send({ kind: 'game-started', firstSeat: '0' });
    send({
      kind: 'seat-names',
      names: [
        { seat: '0', name: 'Viewer' },
        { seat: '1', name: 'Malpelo96 LPO' },
      ],
    });
    await flush();
    expect(posted).toHaveBeenCalledWith(
      { source: BRIDGE_SOURCE, version: 1, kind: 'read-rating', username: 'Viewer' },
      window.location.origin,
    );
    const ladders = (list: unknown[]) =>
      fromTap({ source: BRIDGE_SOURCE, version: 1, kind: 'ladders', ladders: list });
    ladders([
      { format: 'modern', rating: 1400 },
      { format: 'pauper', rating: 1611, rank: 88, provisional: false },
    ]);
    ladders([{ format: 'pauper', rating: 1700 }]); // a later answer never replaces the start's
    send({ kind: 'game-outcome', winnerSeat: '0' });
    await flush();
    expect(saved[0]?.rating).toEqual({ rating: 1611, rank: 88, provisional: false });
    expect(JSON.stringify(saved)).not.toMatch(/Viewer|Malpelo/);
    tracking.dispose();
    posted.mockRestore();
  });

  it('never asks for a standing in a casual match', async () => {
    const posted = vi.spyOn(window, 'postMessage');
    const { tracking } = start();
    send({ kind: 'match-setup', ranked: false });
    send({
      kind: 'match-identity',
      participants: [
        { name: 'Viewer', bot: false },
        { name: 'Malpelo96', bot: false },
      ],
    });
    play();
    await flush();
    expect(posted).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'read-rating' }),
      expect.anything(),
    );
    tracking.dispose();
    posted.mockRestore();
  });

  it('a bot has no fingerprint; without match details, the in-game name is keyed', async () => {
    const bot = start();
    send({
      kind: 'match-identity',
      participants: [
        { name: 'Viewer', bot: false },
        { name: 'Malpelo96', bot: true },
      ],
    });
    play();
    await flush();
    expect(bot.opponentKey).not.toHaveBeenCalled();
    bot.tracking.dispose();
    document.body.innerHTML = '';
    const bare = start();
    play();
    await flush();
    expect(bare.opponentKey).toHaveBeenCalledExactlyOnceWith('Malpelo96 LPO');
    bare.tracking.dispose();
  });

  it('saves a match ended before this tab acted when the client’s id is known (the background keeps one)', async () => {
    const { saved, tracking } = start();
    tapReady(); // no action from this tab
    send({ kind: 'match-identity', id: ID, participants: [] });
    play();
    send({ kind: 'game-outcome', winnerSeat: '1' });
    await flush();
    expect(saved).toHaveLength(1);
    tracking.dispose();
  });
});
