import { expect, type Page, test } from '@playwright/test';

/**
 * Release-update signup (ADR-0027) on the built site. The `updates` Edge Function is stubbed with a
 * route: tests never reach Supabase or Resend. What is checked is the contract the function relies
 * on: a plain form POST with the right fields, and the /updates page rendering each outcome.
 */
const FUNCTION = '**/functions/v1/updates';

/**
 * Answers the form POST like the function does (303 to /updates#status) and records the fields.
 * Playwright cannot fulfill a redirect in WebKit: there the stub answers 204 (the page stays) and
 * `follow()` performs the redirect the function would have sent.
 */
const stubFunction = async (page: Page, browserName: string, status: string, path = '/updates') => {
  const posted: Array<Record<string, string>> = [];
  const target = () => new URL(`${path}#${status}`, page.url()).toString();
  const redirects = browserName !== 'webkit';
  await page.route(FUNCTION, async (route) => {
    const request = route.request();
    expect(request.method()).toBe('POST');
    expect(request.headers()['content-type']).toContain('application/x-www-form-urlencoded');
    posted.push(Object.fromEntries(new URLSearchParams(request.postData() ?? '')));
    await route.fulfill(redirects ? { status: 303, headers: { location: target() } } : { status: 204 });
  });
  const follow = async () => {
    await expect.poll(() => posted.length).toBe(1);
    if (!redirects) await page.goto(target());
  };
  return { posted, follow };
};

test.describe('release-update signup', () => {
  test('footer form: a plain POST with address, language and an empty honeypot, then "check your inbox"', async ({
    page,
    browserName,
  }) => {
    await page.goto('/it');
    const { posted, follow } = await stubFunction(page, browserName, 'check-email', '/it/updates');
    const footer = page.locator('footer');
    const field = footer.getByRole('textbox', { name: 'Indirizzo email' });
    await expect(field).toHaveAttribute('type', 'email');
    await expect(field).toHaveAttribute('autocomplete', 'email');
    // The honeypot is neither visible nor reachable by keyboard or assistive tech.
    await expect(footer.locator('input[name="website"]')).toBeHidden();
    await field.fill('player@example.com');
    await footer.getByRole('button', { name: 'Avvisami' }).click();
    await follow();
    await expect(page).toHaveURL(/\/it\/updates#check-email$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Controlla la posta' })).toBeVisible();
    expect(posted).toEqual([{ intent: 'subscribe', locale: 'it', email: 'player@example.com', website: '' }]);
  });

  test('an invalid address never leaves the page (native validation, no request)', async ({
    page,
    browserName,
  }) => {
    await page.goto('/');
    const { posted } = await stubFunction(page, browserName, 'check-email');
    const footer = page.locator('footer');
    await footer.getByRole('textbox', { name: 'E-mail address' }).fill('not-an-address');
    await footer.getByRole('button', { name: 'Notify me' }).click();
    await expect(page).toHaveURL(/\/$/);
    expect(posted).toEqual([]);
  });

  test('the e-mail link asks for a click, posts the token, and drops it from the address bar', async ({
    page,
    browserName,
  }) => {
    await page.goto('/es/updates?t=v1.token-from-email.sealed#confirm');
    await expect(page.getByRole('heading', { level: 1, name: 'Confirma tu suscripción' })).toBeVisible();
    await expect(page).toHaveURL(/\/es\/updates#confirm$/); // the token is no longer in the URL
    const { posted, follow } = await stubFunction(page, browserName, 'confirmed', '/es/updates');
    await page.getByRole('button', { name: 'Confirmar suscripción' }).click();
    await follow();
    await expect(page.getByRole('heading', { level: 1, name: 'Suscripción confirmada' })).toBeVisible();
    expect(posted).toEqual([{ intent: 'confirm', locale: 'es', token: 'v1.token-from-email.sealed' }]);
  });

  test('every outcome has its own message; the form returns where a retry makes sense', async ({ page }) => {
    const cases = [
      { hash: 'check-email', title: 'Check your inbox', form: false },
      { hash: 'confirmed', title: 'Subscription confirmed', form: false },
      { hash: 'expired', title: 'This link no longer works', form: true },
      { hash: 'invalid', title: 'Check the address', form: true },
      { hash: 'busy', title: 'Too many requests right now', form: true },
      { hash: 'error', title: 'Something went wrong', form: true },
      { hash: '', title: 'Get release updates', form: true },
    ];
    for (const { hash, title, form } of cases) {
      await page.goto(`/updates${hash ? `#${hash}` : ''}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
      await expect(page.getByRole('textbox', { name: 'E-mail address' })).toBeVisible({ visible: form });
    }
    // A confirmation link that lost its token cannot work: say so instead of a dead button. (A fresh
    // load, as from an e-mail: from /updates#… it would be a same-document fragment change.)
    await page.goto('/');
    await page.goto('/updates#confirm');
    await expect(page).toHaveURL(/#expired$/);
  });

  test('the page is not indexed and the footer does not repeat its form', async ({ page }) => {
    await page.goto('/fr/updates');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page.locator('footer form')).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Adresse e-mail' })).toHaveCount(1);
  });
});
