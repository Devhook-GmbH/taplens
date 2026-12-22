import { BRIDGE_SOURCE } from '@taplens/shared/endstep/bridge';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureHistory, HISTORY_PAGE_GAP_MS } from './history-capture';

const page = (rows: unknown[], next: string | null) =>
  window.dispatchEvent(
    new MessageEvent('message', {
      data: { source: BRIDGE_SOURCE, version: 1, kind: 'history-page', rows, next },
      source: window,
      origin: window.location.origin,
    }),
  );
const row = {
  id: 'h-1',
  startedAt: '2026-12-20T20:00:00.000Z',
  result: 'win',
  format: 'pauper',
  ranked: true,
};

afterEach(() => vi.useRealTimers());

describe('captureHistory (content script)', () => {
  it('hands each page to the background, then asks the tap for the next one a second later', async () => {
    vi.useFakeTimers();
    const posted = vi.spyOn(window, 'postMessage');
    const importPage = vi.fn(async () => true);
    const stop = captureHistory({ win: window, importPage });
    page([row], 'cursor-2');
    await vi.advanceTimersByTimeAsync(HISTORY_PAGE_GAP_MS - 1);
    expect(importPage).toHaveBeenCalledWith([row], 'cursor-2');
    expect(posted).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'history-next' }),
      expect.anything(),
    );
    await vi.advanceTimersByTimeAsync(1);
    expect(posted).toHaveBeenCalledWith(
      { source: BRIDGE_SOURCE, version: 1, kind: 'history-next', cursor: 'cursor-2' },
      window.location.origin,
    );
    stop();
    posted.mockRestore();
  });

  it('asks nothing more on the last page, when no import runs, or once stopped', async () => {
    vi.useFakeTimers();
    const posted = vi.spyOn(window, 'postMessage');
    let running = false;
    const stop = captureHistory({ win: window, importPage: async () => running });
    page([row], 'cursor-2'); // no import armed
    running = true;
    page([row], null); // the last page
    await vi.advanceTimersByTimeAsync(HISTORY_PAGE_GAP_MS * 2);
    page([row], 'cursor-3');
    stop();
    await vi.advanceTimersByTimeAsync(HISTORY_PAGE_GAP_MS * 2);
    expect(posted).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'history-next' }),
      expect.anything(),
    );
    posted.mockRestore();
  });
});
