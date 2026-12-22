/** A content-script entry of the extension's own manifest. */
interface ManifestContentScript {
  readonly matches?: readonly string[] | undefined;
  readonly js?: readonly string[] | undefined;
  readonly world?: string | undefined;
}

/**
 * Set by the content script in its isolated world: whether that copy is alive (its extension context
 * valid). Read by `isAttached` through `scripting.executeScript`; the page never sees it.
 */
export const LIVE_CONTENT_SCRIPT = Symbol.for('taplens.endstep-content');

/** Run in a tab's isolated world: does a live copy of the content script already run there? */
export const probeLiveContentScript = (): boolean => {
  const alive = (globalThis as unknown as Record<symbol, unknown>)[Symbol.for('taplens.endstep-content')];
  return typeof alive === 'function' && alive() === true;
};

/** What re-attaching needs of the browser (Chromium's `scripting` and `tabs`; a fake in tests). */
export interface ReattachApi {
  readonly contentScripts: () => readonly ManifestContentScript[];
  readonly queryTabs: (
    urlPatterns: string[],
  ) => Promise<ReadonlyArray<{ readonly id?: number | undefined; readonly status?: string | undefined }>>;
  /** A live copy of the content script runs in the tab (`probeLiveContentScript`). */
  readonly isAttached: (tabId: number) => Promise<boolean>;
  readonly executeScript: (tabId: number, files: string[], world: 'MAIN' | 'ISOLATED') => Promise<unknown>;
}

/**
 * Chromium puts content scripts only into pages loaded after the extension: an install or an update
 * leaves the game client's open tabs without TapLens (the old copy is orphaned) until they are
 * reloaded. Puts the manifest's own content scripts back into those tabs (ADR-0060): the isolated one
 * always; the MAIN-world tap only on `withTap` (an install), since after an update the page still runs
 * the previous tap, which keeps working, and a second one would wrap the sockets twice (the tap also
 * refuses to install twice, claimTap). A tab that refuses (a crashed or discarded page) is skipped.
 * Never into a tab still loading (the manifest's scripts come with the page) nor one where a live copy
 * already runs (a tab loaded after the update, before this ran): a second copy would stop the first
 * (WXT stops older copies) and start over with what it catches mid-game. Never on Firefox, which
 * injects them into open tabs itself. Returns the tabs re-attached.
 */
export const reattachOpenTabs = async (
  api: ReattachApi,
  { withTap }: { withTap: boolean },
): Promise<{ attached: number; failed: number }> => {
  const scripts = api.contentScripts();
  const files = (main: boolean) =>
    scripts.filter((c) => (c.world === 'MAIN') === main).flatMap((c) => [...(c.js ?? [])]);
  const tap = files(true);
  const isolated = files(false);
  const patterns = [...new Set(scripts.flatMap((c) => [...(c.matches ?? [])]))];
  if (isolated.length === 0 || patterns.length === 0) return { attached: 0, failed: 0 };
  let attached = 0;
  let failed = 0;
  for (const tab of await api.queryTabs(patterns)) {
    if (tab.id === undefined || tab.status === 'loading') continue;
    try {
      if (await api.isAttached(tab.id)) continue;
      if (withTap && tap.length > 0) await api.executeScript(tab.id, tap, 'MAIN');
      await api.executeScript(tab.id, isolated, 'ISOLATED');
      attached++;
    } catch {
      failed++;
    }
  }
  return { attached, failed };
};
