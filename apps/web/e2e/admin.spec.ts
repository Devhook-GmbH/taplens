import { expect, type Page, type Route, test } from '@playwright/test';
import { LOCALE_TAGS, LOCALES } from '@taplens/shared/i18n';
import {
  expectNoAxeViolations,
  expectNoHorizontalOverflow,
  isMobileViewport,
  touchTargetProblems,
} from './helpers';

/**
 * Admin dashboard flows against a simulated Supabase backend (page.route): tests never reach a real
 * project. The fake enforces the same contract as the admin-api Edge Function.
 */

const report = {
  id: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
  createdAt: '2026-12-08T09:30:00.000Z',
  resolvedAt: null as string | null,
  status: 'open' as 'open' | 'resolved',
  description: 'Overlay froze after game 2',
  snapshot: {
    extensionVersion: '0.1.0',
    browser: 'chrome',
    browserMajorVersion: 131,
    contractVersion: '2026.12.08',
    overlayCollapsed: false,
    matchesStored: 7,
    events: [
      {
        ts: '2026-12-08T09:29:00.000Z',
        level: 'error',
        code: 'storage.quota-exceeded',
        message: 'match not saved',
      },
    ],
  },
};

const overview = (open: number) => ({
  generatedAt: '2026-12-08T10:00:00.000Z',
  accounts: { total: 200, active7d: 40, active30d: 90 },
  matches: { telemetryGames: 1234, syncedMatches: 321 },
  archetypes: [{ archetypeId: 'modern-tron', games: 300, wins: 140 }],
  sideboardWeeks: [{ isoWeek: '2026-W49', events: 99 }],
  topSideInCards: [{ name: 'Path to Exile', copies: 12 }],
  bugReports: { open, resolved: 1 - open },
});

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};

const fulfill = (route: Route, status: number, body: unknown) =>
  route.fulfill({
    status,
    headers: { ...cors, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

/**
 * `role` is the account's app_metadata.role in the sign-in response; `admin` is the server's verdict
 * (both layers of ADR-0007: role AND ADMIN_EMAILS).
 */
const fakeSupabase = async (page: Page, options: { admin?: boolean; role?: string | null } = {}) => {
  const admin = options.admin ?? true;
  const role = options.role !== undefined ? options.role : admin ? 'admin' : null;
  let state = { ...report };
  const calls: string[] = [];
  await page.route('**/auth/v1/token*', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const { password } = route.request().postDataJSON() as { password?: string };
    return password === 'correct horse'
      ? fulfill(route, 200, {
          access_token: 'test-access',
          refresh_token: 'test-refresh',
          expires_in: 3600,
          user: { email: 'ops@example.test', app_metadata: role ? { provider: 'email', role } : {} },
        })
      : fulfill(route, 400, { error: 'invalid_grant' });
  });
  await page.route('**/auth/v1/logout', (route) => route.fulfill({ status: 204, headers: cors }));
  await page.route('**/functions/v1/admin-api', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (route.request().headers().authorization !== 'Bearer test-access')
      return fulfill(route, 401, { error: 'unauthenticated' });
    const body = route.request().postDataJSON() as { action: string; status?: 'open' | 'resolved' | 'all' };
    calls.push(body.action);
    if (!admin) return fulfill(route, 403, { error: 'forbidden' });
    if (body.action === 'overview') return fulfill(route, 200, overview(state.status === 'open' ? 1 : 0));
    if (body.action === 'bug-reports.list') {
      const visible = body.status === 'all' || body.status === state.status;
      return fulfill(route, 200, { reports: visible ? [state] : [], skipped: 0 });
    }
    state = {
      ...state,
      status: body.status as 'open' | 'resolved',
      resolvedAt: body.status === 'resolved' ? '2026-12-09T10:00:00.000Z' : null,
    };
    return fulfill(route, 200, { report: state });
  });
  return calls;
};

const signIn = async (page: Page, password = 'correct horse') => {
  await page.getByLabel('Email').fill('ops@example.test');
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Accedi' }).click();
};

test.use({ locale: 'it-IT' }); // the original flows assert Italian copy

test.describe('admin dashboard', () => {
  test('is a noindex page whose static HTML carries no data', async ({ request }) => {
    const html = await (await request.get('/admin')).text();
    expect(html).toContain('<meta name="robots" content="noindex"');
    expect(html).not.toMatch(/ops@|modern-tron|Overlay froze/);
    const sitemap = await (await request.get('/sitemap-0.xml')).text();
    expect(sitemap).not.toContain('/admin');
  });

  test('signs in, shows metrics, inspects a sanitized report and resolves it', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()));
    page.on('pageerror', (err) => errors.push(err.message));
    const calls = await fakeSupabase(page);

    await page.goto('/admin');
    await signIn(page, 'wrong');
    await expect(page.getByRole('alert')).toHaveText('Email o password non corrette.');
    errors.length = 0; // the browser logs the deliberate 400 above; from here on, zero errors allowed
    await signIn(page);

    await expect(page.getByRole('heading', { name: 'Panoramica' })).toBeVisible();
    await expect(page.getByText('1234').or(page.getByText('1.234'))).toBeVisible();
    await expect(page.getByText(/\bPro\b|Conversione/)).toHaveCount(0);
    await expect(page.getByText('modern-tron')).toBeVisible();

    await page.locator('summary', { hasText: 'Overlay froze after game 2' }).click();
    await expect(page.getByRole('cell', { name: 'storage.quota-exceeded' })).toBeVisible();

    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: 'Segna come risolto' }).click();
    await expect(page.getByText('Nessuna segnalazione in questa vista.')).toBeVisible();
    await expect.poll(() => calls.filter((c) => c === 'overview').length).toBe(2);

    // The session survives a reload (sessionStorage) and ends on sign-out.
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Panoramica' })).toBeVisible();
    await page.getByRole('button', { name: 'Esci' }).click();
    await expect(page.getByRole('heading', { name: 'Accesso riservato' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  /** Records whether the dashboard was ever in the DOM, even for one frame (the old "flash"). */
  const watchForDashboard = (page: Page) =>
    page.addInitScript(() => {
      const w = window as unknown as { sawDashboard?: boolean };
      new MutationObserver(() => {
        if (document.getElementById('overview-title')) w.sawDashboard = true;
      }).observe(document, { childList: true, subtree: true });
    });
  const sawDashboard = (page: Page) =>
    page.evaluate(() => (window as unknown as { sawDashboard?: boolean }).sawDashboard ?? false);

  test('tells an account without the admin role it is not authorised, without any dashboard flash', async ({
    page,
  }) => {
    const calls = await fakeSupabase(page, { admin: false });
    await watchForDashboard(page);
    await page.goto('/admin');
    await signIn(page);
    await expect(page.getByRole('heading', { name: 'Account non autorizzato' })).toBeVisible();
    expect(await sawDashboard(page)).toBe(false);
    expect(calls).toEqual([]); // denied before any admin-api request
    await page.reload(); // a restored session is denied the same way
    await expect(page.getByRole('heading', { name: 'Account non autorizzato' })).toBeVisible();
    expect(await sawDashboard(page)).toBe(false);
    expect(calls).toEqual([]);
  });

  test('still defers to the server: admin role but not in the allow-list ⇒ not authorised, no data', async ({
    page,
  }) => {
    await fakeSupabase(page, { admin: false, role: 'admin' });
    await page.goto('/admin');
    await signIn(page);
    await expect(page.getByRole('heading', { name: 'Account non autorizzato' })).toBeVisible();
    await expect(page.getByText('modern-tron')).toHaveCount(0);
    await expect(page.getByText('Overlay froze after game 2')).toHaveCount(0);
  });

  test('shows a retryable error when the backend is unreachable', async ({ page }) => {
    await fakeSupabase(page);
    await page.goto('/admin');
    await signIn(page);
    // Both panels must have LOADED before the backend goes away: the heading renders while the
    // overview is still in flight, and an overview request cut by the swap below would fail too
    // (two alerts on a slow engine: the old flaky Firefox failure).
    const overview = page.getByRole('region', { name: 'Panoramica' });
    const reports = page.getByRole('region', { name: 'Bug report' });
    await expect(overview.getByText('1234').or(overview.getByText('1.234'))).toBeVisible();
    await expect(reports.locator('summary', { hasText: 'Overlay froze after game 2' })).toBeVisible();
    await page.unroute('**/functions/v1/admin-api');
    await page.route('**/functions/v1/admin-api', (route) => route.abort('connectionrefused'));
    await page.getByRole('radio', { name: 'Tutti' }).check({ force: true });
    await expect(reports.getByRole('alert')).toHaveText('Dati non disponibili al momento.');
    await expect(reports.getByRole('button', { name: 'Riprova' })).toBeVisible();
    // Changing the reports filter reloads the reports only: the overview keeps its data.
    await expect(overview.getByRole('alert')).toHaveCount(0);
    await expect(overview.getByText('1234').or(overview.getByText('1.234'))).toBeVisible();
  });

  for (const locale of LOCALES) {
    test.describe(`in ${locale}`, () => {
      test.use({ locale: LOCALE_TAGS[locale] });

      test('sign-in and dashboard are accessible, translated and touch friendly', async ({
        page,
        viewport,
      }) => {
        await fakeSupabase(page);
        await page.goto('/admin');
        await expect(page.locator('html')).toHaveAttribute('lang', LOCALE_TAGS[locale]);
        await expectNoAxeViolations(page);
        await page.locator('input[type="email"]').fill('ops@example.test');
        await page.locator('input[type="password"]').fill('correct horse');
        await page.locator('form button[type="submit"]').click();
        await expect(page.locator('#overview-title')).toBeVisible();
        // Audit the dashboard in a freshly loaded document, not in the one the sign-in form turned
        // into: there, axe crashed Firefox's content process ("Page crashed", 29 of 1,320 runs in a
        // 4-vCPU runner-like container); after a reload, 0 of 480. The session survives the reload
        // (sessionStorage).
        await page.reload();
        await expect(page.locator('#overview-title')).toBeVisible();
        await expect(page.locator('dl dd').first()).toBeVisible();
        await page.locator('summary', { hasText: 'Overlay froze after game 2' }).click();
        await expect(page.getByRole('cell', { name: 'storage.quota-exceeded' })).toBeVisible();
        await expectNoAxeViolations(page);
        if (isMobileViewport(viewport)) {
          await expectNoHorizontalOverflow(page);
          expect(await touchTargetProblems(page)).toEqual([]);
        }
      });
    });
  }
});
