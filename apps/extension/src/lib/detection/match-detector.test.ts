import { describe, expect, it, vi } from 'vitest';
import { MatchDetector } from './match-detector';

const selectors = {
  board: '[data-test="board"]',
  opponentName: '[data-test="opp-name"]',
  opponentCardZones: '[data-test="opp-card"]',
  gameLog: '[data-test="log"]',
  turnIndicator: '[data-test="turn"]',
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const mount = () => {
  const root = document.createElement('div');
  document.body.append(root);
  return root;
};

describe('MatchDetector', () => {
  it('stays passive when the selector contract is unmapped', () => {
    const detector = new MatchDetector(document.body);
    const listener = vi.fn();
    detector.subscribe(listener);
    detector.start();
    expect(detector.current).toEqual({ kind: 'unmapped' });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('treats a partially mapped contract as unmapped', () => {
    const detector = new MatchDetector(mount(), { ...selectors, opponentCardZones: null });
    detector.start();
    expect(detector.current.kind).toBe('unmapped');
  });

  it('emits in-game state with opponent cards and returns to idle', async () => {
    const root = mount();
    const detector = new MatchDetector(root, selectors);
    const states: string[] = [];
    detector.subscribe((s) =>
      states.push(s.kind === 'in-game' ? `in-game:${s.opponentCards.join(',')}` : s.kind),
    );
    detector.start();
    detector.start(); // idempotent

    root.innerHTML =
      '<div data-test="board"><span data-test="opp-card" aria-label="Lightning Bolt"></span><span data-test="opp-card"> </span></div>';
    await flush();
    root
      .querySelector('[data-test="board"]')
      ?.insertAdjacentHTML('beforeend', '<span data-test="opp-card">Ponder</span>');
    await flush();
    root.innerHTML = '';
    await flush();

    expect(states).toEqual(['idle', 'in-game:Lightning Bolt', 'in-game:Lightning Bolt,Ponder', 'idle']);
    detector.stop();
  });

  it('degrades to contract-broken on invalid selectors and stops observing', async () => {
    const root = mount();
    const detector = new MatchDetector(root, { ...selectors, board: 'div[[' });
    const listener = vi.fn();
    detector.subscribe(listener);
    detector.start();

    // Browsers report SyntaxError; DOM shims may report a generic DOMException.
    expect(detector.current).toMatchObject({
      kind: 'contract-broken',
      reason: expect.stringMatching(/SyntaxError|DOMException/),
    });
    root.innerHTML = '<div></div>';
    await flush();
    expect(listener).toHaveBeenCalledTimes(2); // initial idle + broken, no re-evaluation storm
  });

  it('unsubscribes listeners', async () => {
    const root = mount();
    const detector = new MatchDetector(root, selectors);
    const listener = vi.fn();
    const unsubscribe = detector.subscribe(listener);
    unsubscribe();
    detector.start();
    root.innerHTML = '<div data-test="board"></div>';
    await flush();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
