import { describe, expect, it, vi } from 'vitest';
import { type DashboardTabsApi, openDashboard } from './dashboard-tab';

const URL = 'chrome-extension://id/dashboard.html';

const api = (create: DashboardTabsApi['tabs']['create']) => {
  const windows = {
    update: vi.fn(async () => undefined),
    create: vi.fn(async () => undefined),
  };
  return { tabs: { create: vi.fn(create) }, windows };
};

describe('openDashboard', () => {
  it('opens right after the game tab, in its window, with the game as opener', async () => {
    const fake = api(async () => ({ windowId: 4 }));
    await expect(openDashboard(URL, { id: 7, index: 2, windowId: 4 }, fake)).resolves.toBe('next-to-game');
    expect(fake.tabs.create).toHaveBeenCalledExactlyOnceWith({
      url: URL,
      openerTabId: 7,
      index: 3,
      windowId: 4,
    });
    expect(fake.windows.update).not.toHaveBeenCalled();
  });

  it('a game in an installed-app or popup window: a regular window gets the tab and comes to the front', async () => {
    const fake = api(async (properties) => {
      if (properties.openerTabId !== undefined) throw new Error('Tabs can only be added to normal windows');
      return { windowId: 9 };
    });
    await expect(openDashboard(URL, { id: 7, index: 0, windowId: 4 }, fake)).resolves.toBe('other-window');
    expect(fake.tabs.create).toHaveBeenLastCalledWith({ url: URL });
    expect(fake.windows.update).toHaveBeenCalledWith(9, { focused: true });
  });

  it('a focus failure does not undo the opened tab', async () => {
    const fake = api(async () => ({ windowId: 9 }));
    fake.windows.update.mockRejectedValueOnce(new Error('no focus'));
    await expect(openDashboard(URL, undefined, fake)).resolves.toBe('other-window');
  });

  it('without any regular window: a new window', async () => {
    const fake = api(async () => {
      throw new Error('No current window');
    });
    await expect(openDashboard(URL, { id: 7, index: 0 }, fake)).resolves.toBe('new-window');
    expect(fake.windows.create).toHaveBeenCalledWith({ url: URL, focused: true });
  });

  it('rejects only when every placement failed', async () => {
    const fake = api(async () => {
      throw new Error('tabs gone');
    });
    fake.windows.create.mockRejectedValueOnce(new Error('windows gone'));
    await expect(openDashboard(URL, undefined, fake)).rejects.toThrow('windows gone');
  });
});
