import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { localePreference, telemetryOptIn } from '../../lib/settings';

const sendMessage = vi.hoisted(() => vi.fn());
vi.mock('../../lib/messaging', () => ({ sendMessage }));

const { App } = await import('./App');

const stats = {
  matches: 4,
  wins: 3,
  losses: 1,
  draws: 0,
  winRate: 0.75,
  playWinRate: 1,
  drawWinRate: null,
  byDeck: [],
};

const snapshot = {
  extensionVersion: '0.1.0',
  browser: 'chrome',
  contractVersion: '2026.12.08',
  overlayCollapsed: false,
  matchesStored: 4,
  events: [],
};

const respond = (handlers: Record<string, () => Promise<unknown>>) =>
  sendMessage.mockImplementation(
    (type: string) => handlers[type]?.() ?? Promise.reject(new Error(`no ${type}`)),
  );

describe('popup <App />', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    sendMessage.mockReset();
    vi.spyOn(fakeBrowser.tabs, 'create').mockResolvedValue({} as never);
  });

  it('shows stats when the background answers', async () => {
    respond({ 'stats:summary': async () => stats });
    render(<App />);
    expect(await screen.findByText('75%')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument(); // no games on the draw yet
  });

  it('shows the empty state for a fresh install', async () => {
    respond({ 'stats:summary': async () => ({ ...stats, matches: 0 }) });
    render(<App />);
    expect(await screen.findByText(/No matches yet/)).toBeInTheDocument();
  });

  it('shows an error with retry when the background is unreachable, then recovers', async () => {
    const user = userEvent.setup();
    sendMessage.mockRejectedValueOnce(new Error('Could not establish connection'));
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Stats are unavailable/);

    respond({ 'stats:summary': async () => stats });
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('75%')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('starts with telemetry OFF and persists the explicit opt-in (and opt-out again)', async () => {
    const user = userEvent.setup();
    respond({ 'stats:summary': async () => stats });
    render(<App />);
    const toggle = screen.getByRole('switch');
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(await telemetryOptIn.getValue()).toBe(false);
    await user.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
    expect(await telemetryOptIn.getValue()).toBe(true);
    await user.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'));
    expect(await telemetryOptIn.getValue()).toBe(false);
  });

  it('never reads the legacy opt-out key: an old "not opted out" user is NOT opted in', async () => {
    await fakeBrowser.storage.local.set({ 'telemetry.optOut.v1': false });
    respond({ 'stats:summary': async () => stats });
    render(<App />);
    await waitFor(() => expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false'));
    expect(await telemetryOptIn.getValue()).toBe(false);
  });

  it('shows telemetry as OFF when the preference cannot be read (privacy-safe default)', async () => {
    await telemetryOptIn.setValue(true);
    vi.spyOn(telemetryOptIn, 'getValue').mockRejectedValueOnce(new Error('storage unavailable'));
    respond({ 'stats:summary': async () => stats });
    render(<App />);
    await waitFor(() => expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false'));
  });

  it('reverts the switch when saving the preference fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(telemetryOptIn, 'setValue').mockRejectedValueOnce(new Error('QuotaExceededError'));
    respond({ 'stats:summary': async () => stats });
    render(<App />);
    const toggle = screen.getByRole('switch');
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await waitFor(() => expect(toggle).toBeEnabled());
    await user.click(toggle);
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'));
    expect(await telemetryOptIn.getValue()).toBe(false);
  });

  it('builds the snapshot, copies it and opens the support page (regression: JSON error tab)', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    respond({ 'stats:summary': async () => stats, 'diagnostics:snapshot': async () => snapshot });
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Report a bug' }));
    expect(await screen.findByText(/"matchesStored": 4/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Copy & open the support page' }));
    expect(writeText).toHaveBeenCalledWith(JSON.stringify(snapshot, null, 2));
    expect(fakeBrowser.tabs.create).toHaveBeenCalledWith({ url: 'https://example.test/support' });
    expect(screen.getByRole('button', { name: /Copied/ })).toBeInTheDocument();
  });

  it('explains when the snapshot cannot be built', async () => {
    const user = userEvent.setup();
    respond({
      'stats:summary': async () => stats,
      'diagnostics:snapshot': () => Promise.reject(new Error('down')),
    });
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Report a bug' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not build the diagnostic snapshot/);
  });

  it('tells the user to copy manually when the clipboard is denied, but still opens the support page', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(
      new DOMException('denied', 'NotAllowedError'),
    );
    respond({ 'stats:summary': async () => stats, 'diagnostics:snapshot': async () => snapshot });
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Report a bug' }));
    await user.click(await screen.findByRole('button', { name: 'Copy & open the support page' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Copy failed/);
    expect(fakeBrowser.tabs.create).toHaveBeenCalled();
  });

  it('sends the reviewed report with a description and confirms it', async () => {
    const user = userEvent.setup();
    respond({
      'stats:summary': async () => stats,
      'diagnostics:snapshot': async () => snapshot,
      'bug-report:send': async () => ({ status: 'sent' }),
    });
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Report a bug' }));
    await user.type(await screen.findByLabelText('What happened? (optional)'), '  Overlay froze  ');
    await user.click(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Thanks — your report was sent.');
    expect(sendMessage).toHaveBeenCalledWith('bug-report:send', { snapshot, description: 'Overlay froze' });
    expect(screen.queryByRole('button', { name: 'Send report' })).not.toBeInTheDocument();
  });

  it('omits an empty description', async () => {
    const user = userEvent.setup();
    respond({
      'stats:summary': async () => stats,
      'diagnostics:snapshot': async () => snapshot,
      'bug-report:send': async () => ({ status: 'sent' }),
    });
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Report a bug' }));
    await user.click(await screen.findByRole('button', { name: 'Send report' }));
    await screen.findByRole('status');
    expect(sendMessage).toHaveBeenCalledWith('bug-report:send', { snapshot });
  });

  it.each([
    ['the backend rejects it', () => Promise.resolve({ status: 'failed', reason: 'http', httpStatus: 503 })],
    ['the background is unreachable', () => Promise.reject(new Error('Could not establish connection'))],
  ])('offers retry and the manual fallback when %s', async (_case, reply) => {
    const user = userEvent.setup();
    respond({
      'stats:summary': async () => stats,
      'diagnostics:snapshot': async () => snapshot,
      'bug-report:send': reply,
    });
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Report a bug' }));
    await user.click(await screen.findByRole('button', { name: 'Send report' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Sending failed/);
    expect(screen.getByRole('button', { name: 'Send report' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Copy & open the support page' })).toBeInTheDocument();
  });

  it('switches language instantly from the selector and persists the choice', async () => {
    const user = userEvent.setup();
    respond({ 'stats:summary': async () => stats });
    render(<App />);
    await user.selectOptions(screen.getByLabelText('Language'), 'de');
    expect(await screen.findByRole('heading', { name: 'Deine Matches' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('de-DE');
    expect(await localePreference.getValue()).toBe('de');
    await user.selectOptions(screen.getByLabelText('Sprache'), 'auto');
    expect(await localePreference.getValue()).toBe('auto');
  });

  it('restores a saved language and ignores corrupted values', async () => {
    await localePreference.setValue('fr');
    respond({ 'stats:summary': async () => stats });
    const { unmount } = render(<App />);
    expect(await screen.findByRole('button', { name: 'Signaler un bug' })).toBeInTheDocument();
    unmount();
    await localePreference.setValue('klingon');
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Report a bug' })).toBeInTheDocument();
  });

  it('opens the support page in the popup language', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await localePreference.setValue('it');
    respond({ 'stats:summary': async () => stats, 'diagnostics:snapshot': async () => snapshot });
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Segnala un bug' }));
    await user.click(await screen.findByRole('button', { name: 'Copia e apri la pagina di supporto' }));
    expect(fakeBrowser.tabs.create).toHaveBeenCalledWith({ url: 'https://example.test/it/support' });
  });

  it('shows the server reference after sending, to quote in a support e-mail', async () => {
    const user = userEvent.setup();
    const reportId = '3f2b8c1e-9a7d-4e21-b0c4-5d6e7f8a9b0c';
    respond({
      'stats:summary': async () => stats,
      'diagnostics:snapshot': async () => snapshot,
      'bug-report:send': async () => ({ status: 'sent', reportId }),
    });
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Report a bug' }));
    await user.click(await screen.findByRole('button', { name: 'Send report' }));
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Thanks — your report was sent.');
    expect(status).toHaveTextContent(`Your reference (quote it if you write to us): ${reportId}`);
  });

  it('opens the bug report as a labelled modal dialog and closes it', async () => {
    const user = userEvent.setup();
    respond({ 'stats:summary': async () => stats, 'diagnostics:snapshot': async () => snapshot });
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Report a bug' }));
    const dialog = await screen.findByRole('dialog', { name: 'Report a bug' });
    expect(dialog).toHaveAttribute('open');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
