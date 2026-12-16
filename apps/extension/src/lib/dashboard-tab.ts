/** The slice of `browser.tabs` / `browser.windows` the dashboard opener needs (fakes in tests). */
export interface DashboardTabsApi {
  readonly tabs: {
    create(properties: {
      url: string;
      windowId?: number;
      openerTabId?: number;
      index?: number;
    }): Promise<{ windowId?: number }>;
  };
  readonly windows: {
    update(windowId: number, info: { focused: boolean }): Promise<unknown>;
    create(data: { url: string; focused: boolean }): Promise<unknown>;
  };
}

/** The tab the request came from (the game), when it came from one. */
export interface OpenerTab {
  readonly id?: number;
  readonly index: number;
  readonly windowId?: number;
}

/** Where the dashboard opened: next to the game (usual), in another window's tab, or a new window. */
export type DashboardPlacement = 'next-to-game' | 'other-window' | 'new-window';

/**
 * Opens the dashboard for the overlay's header logo. Usually right after the game's tab, which stays
 * its opener. A game that runs where tabs cannot be added (installed-app or popup window) makes that
 * call fail: the dashboard then opens in a regular window, brought to the front so the click is never
 * silently lost, and in a new window when there is none. Rejects only if every placement failed.
 */
export const openDashboard = async (
  url: string,
  game: OpenerTab | undefined,
  api: DashboardTabsApi,
): Promise<DashboardPlacement> => {
  if (game?.id !== undefined) {
    try {
      await api.tabs.create({
        url,
        openerTabId: game.id,
        index: game.index + 1,
        ...(game.windowId === undefined ? {} : { windowId: game.windowId }),
      });
      return 'next-to-game';
    } catch {
      // Not a tabbed window (or the game tab just closed): fall through to a regular window.
    }
  }
  try {
    const tab = await api.tabs.create({ url });
    if (tab.windowId !== undefined)
      await api.windows.update(tab.windowId, { focused: true }).catch(() => undefined);
    return 'other-window';
  } catch {
    await api.windows.create({ url, focused: true });
    return 'new-window';
  }
};
