import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type DetectorState, MatchDetector } from './match-detector';

/** Anonymised skeleton of the real game screen (captured 2026-12-13, viewer seat 0). */
const GAME_HTML = readFileSync(resolve('src/lib/detection/fixtures/endstep-game.html'), 'utf8');
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const microtask = (cb: () => void) => queueMicrotask(cb);

const page = () => {
  const app = document.createElement('div');
  app.id = 'root';
  document.body.append(app);
  return app;
};
const mountGame = (app: HTMLElement) => {
  app.insertAdjacentHTML('beforeend', GAME_HTML);
  return app.querySelector('[data-testid="game-root"]') as HTMLElement;
};

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('MatchDetector (DOM side of the adapter)', () => {
  it('reads the viewer seat from the real game screen when it is already mounted', () => {
    mountGame(page());
    const detector = new MatchDetector(document, undefined, { schedule: microtask });
    detector.start();
    expect(detector.current).toEqual({ kind: 'in-game', viewerSeat: '0', spectator: false });
  });

  it('never observes the document: only game-root and its parent’s direct children', () => {
    const observe = vi.spyOn(MutationObserver.prototype, 'observe');
    const app = page();
    const detector = new MatchDetector(document, undefined, { schedule: microtask });
    detector.start();
    expect(observe).not.toHaveBeenCalled(); // no game yet: nothing observed, no polling
    const root = mountGame(app);
    detector.noteGameActivity();
    return flush().then(() => {
      const targets = observe.mock.calls.map(([target, options]) => [target, options?.subtree === true]);
      expect(targets).toEqual([
        [root, true],
        [app, false],
      ]);
      expect(targets.some(([t]) => t === document.body || t === document.documentElement)).toBe(false);
    });
  });

  it('finds a game screen mounted after the first game message, then goes idle when it is removed', async () => {
    const app = page();
    const detector = new MatchDetector(document, undefined, { schedule: microtask });
    const states: DetectorState[] = [];
    detector.subscribe((s) => states.push(s));
    detector.start();
    detector.noteGameActivity(); // traffic arrives before React mounted the screen
    await flush();
    const root = mountGame(app);
    detector.noteGameActivity();
    await flush();
    root.remove();
    await flush();
    expect(states.map((s) => (s.kind === 'in-game' ? `in-game:${s.viewerSeat}` : s.kind))).toEqual([
      'idle',
      'in-game:0',
      'idle',
    ]);
  });

  it('stays in-game while the match route swaps the game screen for the between-games screen (ADR-0059)', async () => {
    const app = page();
    let path = '/game/00000000-0000-4000-8000-000000000001';
    const checks: Array<() => void> = [];
    const detector = new MatchDetector(document, undefined, {
      schedule: microtask,
      path: () => path,
      routeCheck: (cb) => {
        checks.push(cb);
        return () => {
          const i = checks.indexOf(cb);
          if (i >= 0) checks.splice(i, 1);
        };
      },
    });
    const fire = () => checks.shift()?.();
    const states: string[] = [];
    detector.subscribe((s) => states.push(s.kind === 'in-game' ? `in-game:${s.viewerSeat}` : s.kind));
    detector.start();
    let root = mountGame(app);
    detector.noteGameActivity();
    await flush();
    // Game over, no prompt yet: the client renders its waiting screen instead of the game root.
    root.remove();
    app.insertAdjacentHTML('beforeend', '<div class="min-h-screen">Sideboarding for game 3…</div>');
    await flush();
    expect(detector.current.kind).toBe('in-game');
    expect(checks).toHaveLength(1); // one pending route check, nothing else
    fire(); // a second later: still on the route, screen still swapped out
    expect(checks).toHaveLength(1);
    // The prompt arrives: the game root is back, found by the next check (or by game activity).
    app.innerHTML = '';
    root = mountGame(app);
    fire();
    await flush();
    expect(checks).toHaveLength(0);
    // Swapped out again, then the player leaves the match route: now the game is left.
    root.remove();
    await flush();
    path = '/lobby';
    fire();
    expect(states).toEqual(['idle', 'in-game:0', 'idle']);
    expect(checks).toHaveLength(0);
  });

  it('game activity re-attaches the game screen before the route check, and stop cancels the check', async () => {
    const app = page();
    const cancel = vi.fn();
    const detector = new MatchDetector(document, undefined, {
      schedule: microtask,
      path: () => '/game/abc',
      routeCheck: () => cancel,
    });
    detector.start();
    const root = mountGame(app);
    detector.noteGameActivity();
    await flush();
    root.remove();
    await flush();
    mountGame(app);
    detector.noteGameActivity();
    await flush();
    expect(cancel).toHaveBeenCalledTimes(1); // attached: the pending check is dropped
    expect(detector.current).toEqual({ kind: 'in-game', viewerSeat: '0', spectator: false });
    app.querySelector('[data-testid="game-root"]')?.remove();
    await flush();
    detector.stop();
    expect(cancel).toHaveBeenCalledTimes(2);
  });

  it('follows a seat change and coalesces a burst of mutations into one evaluation per frame', async () => {
    const root = mountGame(page());
    const frames: Array<() => void> = [];
    const detector = new MatchDetector(document, undefined, { schedule: (cb) => frames.push(cb) });
    const listener = vi.fn();
    detector.subscribe(listener);
    detector.start();
    const own = root.querySelector('[data-board-view="own"]') as HTMLElement;
    for (let i = 0; i < 200; i++) own.setAttribute('data-board-seat', String(i % 2));
    own.setAttribute('data-board-seat', '1');
    await flush();
    expect(frames).toHaveLength(1); // one scheduled evaluation for the whole burst
    frames.shift()?.();
    expect(detector.current).toEqual({ kind: 'in-game', viewerSeat: '1', spectator: false });
    expect(listener).toHaveBeenCalledTimes(3); // initial idle, seat 0, seat 1
  });

  it('reports a null seat for an unexpected value instead of guessing', () => {
    const root = mountGame(page());
    root.querySelector('[data-board-view="own"]')?.setAttribute('data-board-seat', 'spectator');
    const detector = new MatchDetector(document, undefined, { schedule: microtask });
    detector.start();
    expect(detector.current).toEqual({ kind: 'in-game', viewerSeat: null, spectator: false });
  });

  it('spectator mode: the page flag wins over the own board, and no seat is ever handed out', () => {
    const root = mountGame(page());
    root.setAttribute('data-spectate', 'true'); // the own board still says seat 0
    const detector = new MatchDetector(document, undefined, { schedule: microtask });
    detector.start();
    expect(detector.current).toEqual({ kind: 'in-game', viewerSeat: null, spectator: true });
  });

  it('follows the spectator flag when the client flips it on the mounted game screen', async () => {
    const root = mountGame(page());
    const frames: Array<() => void> = [];
    const detector = new MatchDetector(document, undefined, { schedule: (cb) => frames.push(cb) });
    detector.start();
    expect(detector.current).toEqual({ kind: 'in-game', viewerSeat: '0', spectator: false });
    root.setAttribute('data-spectate', 'true');
    await flush();
    frames.shift()?.();
    expect(detector.current).toEqual({ kind: 'in-game', viewerSeat: null, spectator: true });
  });

  it('stops on a spectator hook that is not a valid selector', () => {
    mountGame(page());
    const detector = new MatchDetector(
      document,
      { gameRoot: '[data-testid="game-root"]', ownBoard: '[data-board-view="own"]', spectatorRoot: 'a[[' },
      { schedule: microtask },
    );
    detector.start();
    expect(detector.current).toMatchObject({ kind: 'contract-broken' });
  });

  it('gives up looking after the frame budget when no game screen ever appears', () => {
    page();
    const frames: Array<() => void> = [];
    const detector = new MatchDetector(document, undefined, {
      schedule: (cb) => frames.push(cb),
      maxLookupFrames: 3,
    });
    detector.start();
    detector.noteGameActivity();
    detector.noteGameActivity(); // already looking: no second loop
    let runs = 0;
    while (frames.length > 0 && runs < 10) {
      frames.shift()?.();
      runs += 1;
    }
    expect(runs).toBe(3);
    expect(detector.current).toEqual({ kind: 'idle' });
  });

  it('stays passive with an unmapped contract and stops on a broken one', () => {
    mountGame(page());
    const unmapped = new MatchDetector(document, { gameRoot: null, ownBoard: null, spectatorRoot: null });
    unmapped.start();
    unmapped.noteGameActivity();
    expect(unmapped.current).toEqual({ kind: 'unmapped' });

    const broken = new MatchDetector(
      document,
      { gameRoot: 'div[[', ownBoard: '[x]', spectatorRoot: '[x]' },
      { schedule: microtask },
    );
    broken.start();
    expect(broken.current).toMatchObject({ kind: 'contract-broken', reason: expect.any(String) });
    broken.noteGameActivity();
    expect(broken.current.kind).toBe('contract-broken');
  });

  it('a stopped detector disconnects its observers and ignores further activity', async () => {
    const root = mountGame(page());
    const detector = new MatchDetector(document, undefined, { schedule: microtask });
    const listener = vi.fn();
    detector.subscribe(listener);
    detector.start();
    detector.stop();
    root.remove();
    detector.noteGameActivity();
    await flush();
    expect(listener).toHaveBeenCalledTimes(2); // idle, in-game — nothing after stop
  });
});
