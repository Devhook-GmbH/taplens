import { describe, expect, it, vi } from 'vitest';
import { LIVE_CONTENT_SCRIPT, probeLiveContentScript, type ReattachApi, reattachOpenTabs } from './reattach';

const MANIFEST = [
  { matches: ['https://endstep.cc/*'], js: ['content-scripts/endstep-tap.js'], world: 'MAIN' },
  { matches: ['https://endstep.cc/*'], js: ['content-scripts/endstep.js'] },
];

const api = (tabs: Array<{ id?: number; status?: string }>, fail: number[] = [], live: number[] = []) => {
  const calls: Array<[number, string[], string]> = [];
  const port: ReattachApi = {
    contentScripts: () => MANIFEST,
    queryTabs: vi.fn(async () => tabs),
    isAttached: async (tabId) => live.includes(tabId),
    executeScript: async (tabId, files, world) => {
      if (fail.includes(tabId)) throw new Error('Cannot access contents of the page');
      calls.push([tabId, files, world]);
    },
  };
  return { port, calls };
};

describe('reattachOpenTabs (open game tabs after an install or update, ADR-0060)', () => {
  it('after an update: the isolated script only, into every open game tab', async () => {
    const { port, calls } = api([{ id: 3 }, { id: 4 }, {}]);
    expect(await reattachOpenTabs(port, { withTap: false })).toEqual({ attached: 2, failed: 0 });
    expect(port.queryTabs).toHaveBeenCalledWith(['https://endstep.cc/*']);
    expect(calls).toEqual([
      [3, ['content-scripts/endstep.js'], 'ISOLATED'],
      [4, ['content-scripts/endstep.js'], 'ISOLATED'],
    ]);
  });

  it('after an install: the MAIN-world tap first, then the isolated script', async () => {
    const { port, calls } = api([{ id: 3 }]);
    await reattachOpenTabs(port, { withTap: true });
    expect(calls).toEqual([
      [3, ['content-scripts/endstep-tap.js'], 'MAIN'],
      [3, ['content-scripts/endstep.js'], 'ISOLATED'],
    ]);
  });

  it('skips a tab that refuses (crashed, discarded) and goes on with the others', async () => {
    const { port, calls } = api([{ id: 3 }, { id: 4 }], [3]);
    expect(await reattachOpenTabs(port, { withTap: false })).toEqual({ attached: 1, failed: 1 });
    expect(calls.map(([id]) => id)).toEqual([4]);
  });

  it('never into a tab still loading, nor one where a live copy already runs', async () => {
    // A second copy would stop the live one and start over mid-game (regression, E2E race).
    const { port, calls } = api(
      [{ id: 3, status: 'loading' }, { id: 4, status: 'complete' }, { id: 5 }],
      [],
      [4],
    );
    expect(await reattachOpenTabs(port, { withTap: true })).toEqual({ attached: 1, failed: 0 });
    expect(calls.map(([id]) => id)).toEqual([5, 5]);
  });

  it('tells whether a live copy runs from the flag that copy set in its isolated world', () => {
    const slot = globalThis as unknown as Record<symbol, unknown>;
    expect(probeLiveContentScript()).toBe(false);
    slot[LIVE_CONTENT_SCRIPT] = () => true;
    expect(probeLiveContentScript()).toBe(true);
    slot[LIVE_CONTENT_SCRIPT] = () => false; // an orphaned copy (extension updated under it)
    expect(probeLiveContentScript()).toBe(false);
    delete slot[LIVE_CONTENT_SCRIPT];
  });

  it('does nothing without content scripts in the manifest', async () => {
    const { port } = api([{ id: 3 }]);
    expect(await reattachOpenTabs({ ...port, contentScripts: () => [] }, { withTap: true })).toEqual({
      attached: 0,
      failed: 0,
    });
    expect(port.queryTabs).not.toHaveBeenCalled();
  });
});
