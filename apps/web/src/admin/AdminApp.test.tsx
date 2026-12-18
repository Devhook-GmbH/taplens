// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AdminApp, type AdminAuth } from './AdminApp';
import type { AdminApi, ApiResult } from './admin-api';
import { fixtureOverview, fixtureReport } from './fixtures';
import { adminStrings } from './i18n';

const strings = adminStrings.en;

const fakeAuth = (
  signedIn = true,
  role: string | null = 'admin',
): AdminAuth & { [K in keyof AdminAuth]: ReturnType<typeof vi.fn> } => {
  let session: { email: string | null; role: string | null } | null = signedIn
    ? { email: 'ops@example.test', role }
    : null;
  return {
    session: vi.fn(() => session),
    signIn: vi.fn(async (email: string) => {
      session = { email, role };
      return {
        ok: true as const,
        session: { accessToken: 'a', refreshToken: 'r', expiresAt: Date.now() + 3_600_000, email, role },
      };
    }),
    signOut: vi.fn(async () => {
      session = null;
    }),
  };
};

const ok = <T,>(data: T): Promise<ApiResult<T>> => Promise.resolve({ ok: true, data });

const fakeApi = (
  overrides: Partial<AdminApi> = {},
): AdminApi & { [K in keyof AdminApi]: ReturnType<typeof vi.fn> } =>
  ({
    overview: vi.fn(() => ok(fixtureOverview)),
    listBugReports: vi.fn(() => ok({ reports: [fixtureReport], skipped: 0 })),
    setBugReportStatus: vi.fn((_id: string, status: 'open' | 'resolved') =>
      ok({ ...fixtureReport, status, resolvedAt: status === 'resolved' ? '2026-12-09T10:00:00.000Z' : null }),
    ),
    ...overrides,
  }) as never;

/** Opens a report by clicking its <summary> line (the description also appears in the expanded body). */
const openReport = async (user: ReturnType<typeof userEvent.setup>, text: string) =>
  user.click(await screen.findByText(text, { selector: 'summary span' }));

const renderApp = (auth = fakeAuth(), api = fakeApi()) => {
  render(<AdminApp auth={auth} api={api} strings={strings} locale="en-GB" />);
  return { auth, api };
};

describe('<AdminApp />', () => {
  it('asks for credentials when there is no session, then shows the dashboard', async () => {
    const user = userEvent.setup();
    const { auth } = renderApp(fakeAuth(false));
    expect(screen.getByRole('heading', { name: 'Restricted area' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Email'), ' ops@example.test ');
    await user.type(screen.getByLabelText('Password'), 'secret');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(auth.signIn).toHaveBeenCalledWith('ops@example.test', 'secret');
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();
    expect(screen.getByText('ops@example.test')).toBeInTheDocument();
  });

  it.each([
    ['invalid-credentials', 'Wrong email or password.'],
    ['network', /service is unreachable/],
  ] as const)('explains a %s sign-in failure', async (reason, message) => {
    const user = userEvent.setup();
    const auth = fakeAuth(false);
    auth.signIn.mockResolvedValueOnce({ ok: false, reason });
    renderApp(auth);
    await user.type(screen.getByLabelText('Email'), 'ops@example.test');
    await user.type(screen.getByLabelText('Password'), 'x');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('renders KPIs, distributions and the privacy note', async () => {
    renderApp();
    expect(await screen.findByText('Active accounts · 7 days')).toBeInTheDocument();
    expect(screen.getByText('Active accounts · 7 days').nextElementSibling).toHaveTextContent('40');
    expect(screen.getByText('1,234')).toBeInTheDocument();
    // TapLens is free: no plan or conversion KPI is ever shown.
    expect(screen.queryByText(/\bPro\b|conversion|lifetime/i)).not.toBeInTheDocument();
    expect(screen.getByText(/anonymous by design/)).toBeInTheDocument();
    const archetypes = screen
      .getByRole('heading', { name: 'Most-faced opponent archetypes' })
      .closest('section');
    expect(within(archetypes as HTMLElement).getAllByRole('listitem')).toHaveLength(2);
    expect(
      within(archetypes as HTMLElement).getByText('300 games · 140 won by the player'),
    ).toBeInTheDocument();
  });

  it('shows empty states for distributions without data', async () => {
    renderApp(
      fakeAuth(),
      fakeApi({
        overview: () => ok({ ...fixtureOverview, archetypes: [], sideboardWeeks: [], topSideInCards: [] }),
      }),
    );
    expect(await screen.findAllByText('No data yet.')).toHaveLength(3);
  });

  it('inspects a bug report snapshot and marks it as resolved', async () => {
    const user = userEvent.setup();
    const { api } = renderApp();
    await openReport(user, 'Overlay froze after game 2');
    expect(screen.getByText('storage.quota-exceeded')).toBeInTheDocument();
    expect(screen.getByText('Matches stored locally').nextElementSibling).toHaveTextContent('7');
    expect(screen.getByText('chrome 131')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mark as resolved' }));
    expect(api.setBugReportStatus).toHaveBeenCalledWith(fixtureReport.id, 'resolved');
    // The "open" view no longer contains it, and the overview counters are refreshed.
    expect(await screen.findByText('No reports in this view.')).toBeInTheDocument();
    await waitFor(() => expect(api.overview).toHaveBeenCalledTimes(2));
  });

  it('filters reports and can reopen a resolved one in the "all" view', async () => {
    const user = userEvent.setup();
    const resolved = {
      ...fixtureReport,
      status: 'resolved' as const,
      resolvedAt: '2026-12-09T10:00:00.000Z',
    };
    const api = fakeApi({ listBugReports: vi.fn(() => ok({ reports: [resolved], skipped: 2 })) });
    renderApp(fakeAuth(), api);
    await user.click(await screen.findByRole('radio', { name: 'All' }));
    expect(api.listBugReports).toHaveBeenLastCalledWith('all');
    expect(await screen.findByText('2 unreadable reports left out of the list.')).toBeInTheDocument();
    await openReport(user, 'Overlay froze after game 2');
    expect(screen.getByText(/Resolved on/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reopen' }));
    expect(api.setBugReportStatus).toHaveBeenCalledWith(fixtureReport.id, 'open');
    expect(await screen.findByRole('button', { name: 'Mark as resolved' })).toBeInTheDocument();
  });

  it('keeps the report and explains when the update fails', async () => {
    const user = userEvent.setup();
    renderApp(
      fakeAuth(),
      fakeApi({ setBugReportStatus: () => Promise.resolve({ ok: false, reason: 'network' }) }),
    );
    await openReport(user, 'Overlay froze after game 2');
    await user.click(screen.getByRole('button', { name: 'Mark as resolved' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Update failed. Try again.');
    expect(screen.getByRole('button', { name: 'Mark as resolved' })).toBeEnabled();
  });

  it('flags a report whose snapshot no longer matches the schema', async () => {
    const user = userEvent.setup();
    renderApp(
      fakeAuth(),
      fakeApi({
        listBugReports: () =>
          ok({ reports: [{ ...fixtureReport, snapshot: null, description: null }], skipped: 0 }),
      }),
    );
    await openReport(user, 'No description');
    expect(screen.getByRole('alert')).toHaveTextContent(/does not match the current schema/);
  });

  it('shows an explicit error with retry instead of an endless spinner', async () => {
    const user = userEvent.setup();
    const overview = vi
      .fn<AdminApi['overview']>()
      .mockResolvedValueOnce({ ok: false, reason: 'network' })
      .mockResolvedValue({ ok: true, data: fixtureOverview });
    renderApp(fakeAuth(), fakeApi({ overview }));
    const overviewSection = (await screen.findByRole('heading', { name: 'Overview' })).closest(
      'section',
    ) as HTMLElement;
    expect(await within(overviewSection).findByRole('alert')).toHaveTextContent(
      'Data is unavailable right now.',
    );
    await user.click(within(overviewSection).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Active accounts · 7 days')).toBeInTheDocument();
  });

  it('returns to sign-in with a notice when the session expired', async () => {
    const auth = fakeAuth();
    renderApp(auth, fakeApi({ overview: () => Promise.resolve({ ok: false, reason: 'unauthenticated' }) }));
    expect(await screen.findByText('Session expired: please sign in again.')).toBeInTheDocument();
    expect(auth.signOut).toHaveBeenCalled();
  });

  it('tells a non-admin account it is not authorised and lets it sign out', async () => {
    const user = userEvent.setup();
    const auth = fakeAuth();
    renderApp(auth, fakeApi({ listBugReports: () => Promise.resolve({ ok: false, reason: 'forbidden' }) }));
    expect(await screen.findByRole('heading', { name: 'Account not authorised' })).toBeInTheDocument();
    expect(screen.queryByText('Active accounts · 7 days')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(auth.signOut).toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Restricted area' })).toBeInTheDocument();
  });

  it.each([
    ['a restored session', true],
    ['a fresh sign-in', false],
  ])('never mounts the dashboard for an account without the admin role (%s)', async (_name, signedIn) => {
    const user = userEvent.setup();
    const api = fakeApi();
    renderApp(fakeAuth(signedIn, null), api);
    if (!signedIn) {
      await user.type(screen.getByLabelText('Email'), 'someone@example.test');
      await user.type(screen.getByLabelText('Password'), 'secret');
      await user.click(screen.getByRole('button', { name: 'Sign in' }));
    }
    expect(await screen.findByRole('heading', { name: 'Account not authorised' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Overview' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Bug reports' })).not.toBeInTheDocument();
    expect(api.overview).not.toHaveBeenCalled();
    expect(api.listBugReports).not.toHaveBeenCalled();
  });

  it('handles auth failures raised by a triage action', async () => {
    const user = userEvent.setup();
    renderApp(
      fakeAuth(),
      fakeApi({ setBugReportStatus: () => Promise.resolve({ ok: false, reason: 'forbidden' }) }),
    );
    await openReport(user, 'Overlay froze after game 2');
    await user.click(screen.getByRole('button', { name: 'Mark as resolved' }));
    expect(await screen.findByRole('heading', { name: 'Account not authorised' })).toBeInTheDocument();
  });
});
