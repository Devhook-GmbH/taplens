import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { extensionMessages } from '../../locales';
import { accountMessages } from '../../locales/account';
import type { AccountApi } from './AccountPanel';
import { AccountSection } from './AccountSection';

const strings = accountMessages.en;

const fakeApi = (overrides: Partial<AccountApi> = {}) => {
  let signedIn = false;
  const api: AccountApi = {
    status: vi.fn(async () =>
      signedIn
        ? { signedIn: true as const, email: 'player@example.test', lastSyncedAt: null, pending: 2 }
        : { signedIn: false as const },
    ),
    requestCode: vi.fn(async () => 'sent' as const),
    verify: vi.fn(async () => {
      signedIn = true;
      return 'signed-in' as const;
    }),
    sync: vi.fn(async () => ({ status: 'synced' as const, at: '2026-12-14T10:00:00.000Z', skipped: 0 })),
    signOut: vi.fn(async () => {
      signedIn = false;
    }),
    remove: vi.fn(async () => {
      signedIn = false;
      return 'deleted' as const;
    }),
    consent: vi.fn(async () => true),
    ...overrides,
  };
  return api;
};

const TITLE = extensionMessages.en.popup.account;

/** Renders the real section: the panel is lazily loaded when the summary is opened. */
const open = async (api: AccountApi) => {
  const user = userEvent.setup();
  render(<AccountSection api={api} locale="en" title={TITLE} privacyUrl="https://example.test/privacy" />);
  await user.click(screen.getByText(TITLE));
  await screen.findByRole('link', { name: strings.accountPrivacy });
  return user;
};

describe('<AccountSection /> (optional account, ADR-0017)', () => {
  it('loads nothing and asks the background nothing until the player opens it', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<AccountSection api={api} locale="en" title={TITLE} privacyUrl="https://example.test/privacy" />);
    expect(screen.getByText(TITLE)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: strings.accountPrivacy })).not.toBeInTheDocument();
    expect(api.status).not.toHaveBeenCalled();

    await user.click(screen.getByText(TITLE));
    expect(await screen.findByRole('link', { name: strings.accountPrivacy })).toBeInTheDocument();
    expect(api.status).toHaveBeenCalledOnce();

    // Closing and reopening keeps the loaded panel (and what was typed): no second status call.
    await user.type(await screen.findByLabelText(strings.accountEmail), 'player@example.test');
    await user.click(screen.getByText(TITLE));
    await user.click(screen.getByText(TITLE));
    expect(screen.getByLabelText(strings.accountEmail)).toHaveValue('player@example.test');
    expect(api.status).toHaveBeenCalledOnce();
  });

  it('signs in with an e-mail and a 6-digit code typed in the popup', async () => {
    const api = fakeApi();
    const user = await open(api);
    expect(screen.getByRole('link', { name: strings.accountPrivacy })).toHaveAttribute(
      'href',
      'https://example.test/privacy',
    );
    await user.type(await screen.findByLabelText(strings.accountEmail), 'player@example.test');
    await user.click(screen.getByRole('button', { name: strings.accountSendCode }));
    expect(api.consent).toHaveBeenCalledOnce();
    expect(api.requestCode).toHaveBeenCalledWith('player@example.test');
    expect(await screen.findByText('We sent a 6-digit code to player@example.test.')).toBeInTheDocument();

    await user.type(screen.getByLabelText(strings.accountCode), '12a3456');
    expect(screen.getByLabelText(strings.accountCode)).toHaveValue('123456');
    await user.click(screen.getByRole('button', { name: strings.accountSignIn }));
    expect(api.verify).toHaveBeenCalledWith('player@example.test', '123456');
    expect(await screen.findByText('Signed in as player@example.test')).toBeInTheDocument();
    expect(screen.getByText(/Not synced yet · 2 changes waiting to sync/)).toBeInTheDocument();
  });

  it('explains refused consent, wrong codes and failures, and lets the player change e-mail', async () => {
    const api = fakeApi({
      consent: vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true),
      verify: vi.fn(async () => 'invalid-code' as const),
    });
    const user = await open(api);
    await user.type(await screen.findByLabelText(strings.accountEmail), 'player@example.test');
    await user.click(screen.getByRole('button', { name: strings.accountSendCode }));
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.accountNoConsent);
    expect(api.requestCode).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: strings.accountSendCode }));
    await user.type(await screen.findByLabelText(strings.accountCode), '000000');
    await user.click(screen.getByRole('button', { name: strings.accountSignIn }));
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.accountInvalidCode);
    await user.click(screen.getByRole('button', { name: strings.accountOtherEmail }));
    expect(screen.getByLabelText(strings.accountEmail)).toBeInTheDocument();

    vi.mocked(api.requestCode).mockRejectedValueOnce(new Error('background gone'));
    await user.click(screen.getByRole('button', { name: strings.accountSendCode }));
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.accountFailed);
    vi.mocked(api.requestCode).mockResolvedValueOnce('rate-limited');
    await user.click(screen.getByRole('button', { name: strings.accountSendCode }));
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.accountRateLimited);
  });

  it('syncs, signs out, and deletes the account after an explicit second step', async () => {
    const api = fakeApi();
    await api.verify('player@example.test', '123456');
    const user = await open(api);
    await user.click(await screen.findByRole('button', { name: strings.accountSyncNow }));
    expect(api.sync).toHaveBeenCalledOnce();

    vi.mocked(api.sync).mockResolvedValueOnce({ status: 'failed', reason: 'network' });
    await user.click(screen.getByRole('button', { name: strings.accountSyncNow }));
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.accountFailed);

    expect(screen.queryByRole('button', { name: strings.accountDeleteConfirm })).not.toBeVisible();
    await user.click(screen.getByText(strings.accountDelete));
    await user.click(screen.getByRole('button', { name: strings.accountDeleteConfirm }));
    expect(api.remove).toHaveBeenCalledOnce();
    expect(await screen.findByRole('status')).toHaveTextContent(strings.accountDeleted);
    expect(await screen.findByLabelText(strings.accountEmail)).toBeInTheDocument();
  });

  it('signs out, keeping the panel usable', async () => {
    const api = fakeApi();
    await api.verify('player@example.test', '123456');
    const user = await open(api);
    const panel = (await screen.findByText('Signed in as player@example.test')).closest('div') as HTMLElement;
    await user.click(within(panel).getByRole('button', { name: strings.accountSignOut }));
    expect(api.signOut).toHaveBeenCalledOnce();
    expect(await screen.findByLabelText(strings.accountEmail)).toBeInTheDocument();
  });

  it('falls back to the signed-out form when the status cannot be read', async () => {
    await open(fakeApi({ status: vi.fn().mockRejectedValue(new Error('no background')) }));
    expect(await screen.findByLabelText(strings.accountEmail)).toBeInTheDocument();
  });
});
