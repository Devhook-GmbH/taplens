import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { setImmediate as nextTask } from 'node:timers/promises';
import { projectFrame } from '@taplens/shared/endstep/protocol';
import { EndstepMatchTracker } from '@taplens/shared/endstep/tracker';
import { afterAll, describe, expect, it } from 'vitest';
import { type DetectorState, MatchDetector } from './match-detector';

/**
 * Stress & memory suite for the match tracker (run with `pnpm test:perf`, CI job "perf").
 *
 * Two halves of the endstep.cc adapter (ADR-0015), each fed 1 000 events of an intense game:
 * - DOM: rapid, mixed mutations inside a realistic game screen (~1 500 nodes, the same semantic
 *   hooks as the captured fixture) while the detector watches only `game-root`;
 * - protocol: game-socket frames (recorded fixture cycled, plus card events and large deltas)
 *   through the allow-list projection and the match tracker.
 * happy-dom is markedly slower than Blink, so the DOM budgets are an upper bound of what players see.
 * Deterministic by construction: seeded PRNG, no wall-clock dependency except the measurements.
 */

const EVENTS = 1_000;
/** Per-event processing budget (event → state settled), asserted on p99 after warm-up. */
const PER_EVENT_BUDGET_MS = 5;
/**
 * Independent measurement rounds; the budget is asserted on the best one. Latency is wall-clock, so
 * preemption by co-tenant jobs on a shared CI runner only ever adds time: the fastest round is the
 * closest estimate of our own cost, while a genuine regression slows every round and still fails.
 */
const ROUNDS = 3;
/** A main-thread task longer than this is a "long task" (RAIL / Long Tasks API). */
const LONG_TASK_MS = 50;
/** Guard rail only: leak-freedom is asserted structurally (WeakRef on states and removed nodes). */
const HEAP_GUARD_RAIL_BYTES = 32 * 1024 * 1024;
/** One evaluation per batch, like requestAnimationFrame; a task boundary stands in for a frame here. */
const frameLikeSchedule = (callback: () => void) => queueMicrotask(callback);

const CARD_POOL = [
  'Lightning Bolt',
  'Counterspell',
  'Ponder',
  'Brainstorm',
  'Thoughtseize',
  'Fatal Push',
  'Ragavan, Nimble Pilferer',
  'Murktide Regent',
  'Solitude',
  'Fury',
  'Primeval Titan',
  'Urza, Lord High Artificer',
] as const;

const gc = (globalThis as { gc?: () => void }).gc;

/** Two full collections separated by a task, so WeakRef targets kept alive by the current job are released. */
const collect = async () => {
  if (!gc) throw new Error('globalThis.gc is unavailable: run through vitest.perf.config.ts (--expose-gc)');
  gc();
  await nextTask();
  gc();
};

/** mulberry32: tiny seeded PRNG, so every run replays exactly the same game. */
const prng = (seed: number) => {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
};

interface Board {
  readonly root: HTMLElement;
  readonly gameRoot: HTMLElement;
  readonly ownBoard: HTMLElement;
  readonly otherBoard: HTMLElement;
  readonly log: HTMLElement;
  readonly life: Text;
}

const buildBoard = (): Board => {
  const root = document.createElement('div');
  root.innerHTML = `
    <aside>${'<button class="ui">menu</button>'.repeat(40)}</aside>
    <div data-testid="game-root">
      <div data-testid="opp-life"><span aria-label="20 life">20</span></div>
      <div data-board-view="other" data-board-seat="1"></div>
      <div data-board-view="own" data-board-seat="0"></div>
      <div role="log" aria-label="Game log"><ol></ol></div>
    </div>
    <div data-test="chat">${'<p class="msg"><span>gg</span><time>00:00</time></p>'.repeat(150)}</div>`;
  document.body.append(root);
  const q = (selector: string) => root.querySelector<HTMLElement>(selector) as HTMLElement;
  const ownBoard = q('[data-board-view="own"]');
  for (let i = 0; i < 40; i++) ownBoard.append(card(CARD_POOL[i % CARD_POOL.length] ?? 'Island', i));
  const otherBoard = q('[data-board-view="other"]');
  for (let i = 0; i < 20; i++) otherBoard.append(card(CARD_POOL[i % CARD_POOL.length] ?? 'Island', 100 + i));
  const log = q('[role="log"] ol');
  for (let i = 0; i < 100; i++) log.append(logLine(`setup ${i}`));
  return {
    root,
    gameRoot: q('[data-testid="game-root"]'),
    ownBoard,
    otherBoard,
    log,
    life: q('[data-testid="opp-life"] span').firstChild as Text,
  };
};

const card = (name: string, id: number) => {
  const el = document.createElement('div');
  el.dataset.cardId = String(id);
  el.setAttribute('role', 'button');
  el.setAttribute('aria-label', name);
  el.innerHTML = `<img alt="${name}"><span class="pt">2/2</span>`;
  return el;
};

const logLine = (text: string) => {
  const li = document.createElement('li');
  li.textContent = text;
  return li;
};

type DomEvent = (board: Board, rand: () => number, i: number) => void;

const pick = (rand: () => number) => CARD_POOL[Math.floor(rand() * CARD_POOL.length)] ?? 'Island';
const removeRandom = (zone: HTMLElement, rand: () => number) =>
  zone.children[Math.floor(rand() * zone.children.length)]?.remove();

/** Weighted mix of what a busy turn looks like. DOM size stays bounded, like a real client. */
const EVENT_MIX: ReadonlyArray<readonly [number, DomEvent]> = [
  [
    0.35,
    ({ log }, _r, i) => {
      log.append(logLine(`Event ${i}: something resolved`));
      if (log.children.length > 150) log.firstElementChild?.remove();
    },
  ],
  [
    0.2,
    ({ otherBoard }, rand, i) => {
      otherBoard.append(card(pick(rand), 1_000 + i));
      if (otherBoard.children.length > 40) removeRandom(otherBoard, rand);
    },
  ],
  [0.1, ({ otherBoard }, rand) => removeRandom(otherBoard, rand)],
  [
    0.15,
    ({ ownBoard }, rand, i) => {
      if ((rand() < 0.5 && ownBoard.children.length > 10) || ownBoard.children.length >= 60)
        removeRandom(ownBoard, rand);
      else ownBoard.append(card(pick(rand), 5_000 + i));
    },
  ],
  [
    0.1,
    ({ life }, rand) => {
      life.data = String(Math.floor(rand() * 20) + 1); // characterData: not observed
    },
  ],
  [
    0.1,
    ({ ownBoard }, rand) => {
      // Tapping: an attribute outside the filter, must cost nothing.
      ownBoard.children[Math.floor(rand() * ownBoard.children.length)]?.toggleAttribute('data-tapped');
    },
  ],
];

const nextEvent = (rand: () => number): DomEvent => {
  let roll = rand();
  for (const [weight, event] of EVENT_MIX) {
    roll -= weight;
    if (roll <= 0) return event;
  }
  return EVENT_MIX[0]?.[1] as DomEvent;
};

const percentile = (sorted: readonly number[], p: number) =>
  sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? Number.NaN;

const summarize = (samples: readonly number[]) => {
  const sorted = [...samples].sort((a, b) => a - b);
  const round = (n: number) => Math.round(n * 1_000) / 1_000;
  return {
    events: samples.length,
    meanMs: round(samples.reduce((a, b) => a + b, 0) / samples.length),
    p50Ms: round(percentile(sorted, 50)),
    p95Ms: round(percentile(sorted, 95)),
    p99Ms: round(percentile(sorted, 99)),
    maxMs: round(sorted.at(-1) ?? Number.NaN),
  };
};

/** Plays `count` DOM events, awaiting the detector after each one; returns per-event latencies (ms). */
const play = async (board: Board, rand: () => number, count: number, offset = 0) => {
  const samples: number[] = [];
  for (let i = 0; i < count; i++) {
    const event = nextEvent(rand);
    const start = performance.now();
    event(board, rand, offset + i);
    await nextTask(); // MutationObserver microtask + the batched evaluation have run
    samples.push(performance.now() - start);
  }
  return samples;
};

const report: Record<string, unknown> = { budgetMs: PER_EVENT_BUDGET_MS, longTaskMs: LONG_TASK_MS };

afterAll(() => {
  // Uploaded as a CI artifact (job "perf") so regressions can be compared across runs.
  mkdirSync('perf-results', { recursive: true });
  writeFileSync('perf-results/match-detector.json', `${JSON.stringify(report, null, 2)}\n`);
  console.info('[perf] match-detector', JSON.stringify(report));
});

describe('MatchDetector under an intense game (1 000 DOM events inside game-root)', () => {
  it(`processes each event in under ${PER_EVENT_BUDGET_MS} ms (p99) and never blocks the main thread`, async () => {
    const board = buildBoard();
    const detector = new MatchDetector(board.root, undefined, { schedule: frameLikeSchedule });
    let last: DetectorState = detector.current;
    detector.subscribe((s) => {
      last = s;
    });
    detector.start();
    const rand = prng(42);
    await play(board, rand, 100); // warm-up (JIT, selector caches)
    const rounds = [];
    for (let r = 0; r < ROUNDS; r++)
      rounds.push(summarize(await play(board, rand, EVENTS, 100 + r * EVENTS)));
    const best = rounds.reduce((a, b) => (b.p99Ms < a.p99Ms ? b : a));
    report.dom = { best, rounds };
    expect(best.events).toBe(EVENTS);
    expect(best.p99Ms).toBeLessThan(PER_EVENT_BUDGET_MS);
    expect(best.maxMs).toBeLessThan(LONG_TASK_MS);
    expect(last).toEqual({ kind: 'in-game', viewerSeat: '0', spectator: false });
    detector.stop();
    board.root.remove();
  });

  it('coalesces a synchronous burst of 1 000 mutations into a single evaluation', async () => {
    const board = buildBoard();
    let scheduled = 0;
    const detector = new MatchDetector(board.root, undefined, {
      schedule: (cb) => {
        scheduled += 1;
        queueMicrotask(cb);
      },
    });
    let emissions = 0;
    detector.subscribe(() => {
      emissions += 1;
    });
    detector.start();
    emissions = 0;
    const cards = Array.from({ length: EVENTS }, (_, i) => card(pick(prng(i)), 9_000 + i)); // built outside the timer
    const start = performance.now();
    for (const el of cards) board.otherBoard.append(el);
    board.ownBoard.setAttribute('data-board-seat', '1');
    await nextTask();
    const processingMs = performance.now() - start;
    report.burst = {
      mutations: EVENTS + 1,
      scheduled,
      emissions,
      processingMs: Math.round(processingMs * 1_000) / 1_000,
    };
    expect(scheduled).toBe(1);
    expect(emissions).toBe(1);
    expect(processingMs).toBeLessThan(LONG_TASK_MS);
    expect(detector.current).toEqual({ kind: 'in-game', viewerSeat: '1', spectator: false });
    detector.stop();
    board.root.remove();
  });

  it('retains neither past states nor removed DOM nodes during a long game', async () => {
    const board = buildBoard();
    const detector = new MatchDetector(board.root, undefined, { schedule: frameLikeSchedule });
    const states: WeakRef<DetectorState>[] = [];
    detector.subscribe((s) => states.push(new WeakRef(s)));
    detector.start();
    const removed: WeakRef<Node>[] = [];
    const watcher = new MutationObserver((records) => {
      for (const r of records) for (const n of r.removedNodes) removed.push(new WeakRef(n));
    });
    watcher.observe(board.gameRoot, { childList: true, subtree: true });
    await collect();
    const before = process.memoryUsage().heapUsed;
    const rand = prng(7);
    for (let i = 0; i < EVENTS; i++) {
      nextEvent(rand)(board, rand, i);
      if (i % 10 === 0) board.ownBoard.setAttribute('data-board-seat', String((i / 10) % 2));
      await nextTask();
    }
    watcher.disconnect();
    await collect();
    const growth = process.memoryUsage().heapUsed - before;
    const liveStates = states.filter((w) => w.deref() !== undefined).length;
    const liveRemoved = removed.filter((w) => w.deref() !== undefined).length;
    report.memory = {
      states: states.length,
      removedNodes: removed.length,
      liveStates,
      liveRemoved,
      heapGrowthBytes: growth,
    };
    expect(states.length).toBeGreaterThan(50);
    expect(removed.length).toBeGreaterThan(50);
    expect(liveStates).toBe(1); // only the current state is held
    expect(liveRemoved).toBe(0); // the detector never keeps detached nodes alive
    expect(growth).toBeLessThan(HEAP_GUARD_RAIL_BYTES);
    detector.stop();
    board.root.remove();
  });

  it('releases stopped detectors even when the page outlives them (content-script reloads)', async () => {
    const board = buildBoard();
    // Created and stopped in a synchronous helper: a suspended async frame would otherwise keep the
    // last loop variable alive across the `await` below (a property of the test, not the detector).
    const churn = (): WeakRef<MatchDetector>[] =>
      Array.from({ length: 20 }, () => {
        const detector = new MatchDetector(board.root, undefined, { schedule: frameLikeSchedule });
        detector.subscribe((_state: DetectorState) => undefined);
        detector.start();
        detector.stop();
        return new WeakRef(detector);
      });
    const refs = churn();
    await collect();
    const retained = refs.filter((r) => r.deref() !== undefined).length;
    report.reloads = { created: refs.length, retained };
    expect(retained).toBe(0);
    board.root.remove();
  });
});

describe('Protocol adapter under an intense game (1 000 game-socket frames)', () => {
  const load = (name: string) =>
    JSON.parse(readFileSync(resolve(`../../packages/shared/src/endstep/fixtures/${name}`), 'utf8')) as {
      frames: unknown[];
      deck?: Array<{ name: string; count: number }>;
    };
  const bo3 = load('game-stream-bo3.json');
  // Full states with the viewer's own cards (draw odds, ADR-0016): the heaviest frames to project.
  const odds = load('game-stream-draw-odds.json');
  const fixture = { frames: [...bo3.frames, ...odds.frames] };
  const deck = new Map((odds.deck ?? []).map(({ name, count }) => [name, count]));

  /** Recorded frames cycled, interleaved with card events and large state deltas (ignored cheaply). */
  const frames = (rand: () => number): string[] => {
    const out: string[] = [];
    const delta = JSON.stringify({
      type: 'GAME_DELTA',
      patch: Array.from({ length: 200 }, (_, i) => ({
        op: 'replace',
        path: `/players/0/hand/${i}`,
        value: { name: 'Hidden card' },
      })),
    });
    for (let i = 0; i < EVENTS; i++) {
      const roll = rand();
      if (roll < 0.4) out.push(JSON.stringify(fixture.frames[i % fixture.frames.length]));
      else if (roll < 0.8)
        out.push(
          JSON.stringify({
            type: 'GAME_EVENT',
            protocolVersion: 1,
            payload: { type: 'SPELL_CAST', playerIndex: '1', cardName: pick(rand), message: 'x cast y' },
          }),
        );
      else out.push(delta);
    }
    return out;
  };

  it(`projects and tracks each frame in under ${PER_EVENT_BUDGET_MS} ms (p99)`, () => {
    const rounds = [];
    for (let r = 0; r < ROUNDS; r++) {
      const tracker = new EndstepMatchTracker(
        { now: () => new Date(0), newId: () => '00000000-0000-4000-8000-000000000000' },
        () => undefined,
      );
      tracker.setViewerSeat('0');
      const samples: number[] = [];
      for (const data of frames(prng(100 + r))) {
        const start = performance.now();
        const p = projectFrame(data);
        if (p.kind === 'messages') for (const m of p.messages) tracker.handle(m);
        tracker.libraryView(deck); // recomputed on every publish by the content script
        samples.push(performance.now() - start);
      }
      rounds.push(summarize(samples));
    }
    const best = rounds.reduce((a, b) => (b.p99Ms < a.p99Ms ? b : a));
    report.protocol = { best, rounds };
    expect(best.events).toBe(EVENTS);
    expect(best.p99Ms).toBeLessThan(PER_EVENT_BUDGET_MS);
    expect(best.maxMs).toBeLessThan(LONG_TASK_MS);
  });
});
