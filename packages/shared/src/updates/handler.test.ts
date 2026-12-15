import { describe, expect, it, vi } from 'vitest';
import { LOCALES } from '../i18n/locales.ts';
import { confirmationEmailMessages, renderConfirmationEmail } from './confirmation-email.ts';
import { UPDATES_FUNCTION_PATH, updatesConfirmUrl, updatesPagePath, updatesStatusUrl } from './contract.ts';
import { type ClaimResult, createUpdatesHandler, type UpdatesPorts } from './handler.ts';
import { sealToken } from './token.ts';

const SITE = 'https://site.test';
const SECRET = 'a-server-secret-of-at-least-32-characters!';
const NOW = Date.UTC(2026, 11, 15, 12);

const setup = (overrides: Partial<UpdatesPorts> = {}, claim: ClaimResult = 'ok') => {
  const ports = {
    claim: vi.fn(async () => claim),
    sendConfirmation: vi.fn(async () => true),
    subscribe: vi.fn(async () => true),
    recordConsent: vi.fn(async () => undefined),
    ...overrides,
  };
  const log = vi.fn();
  const handle = createUpdatesHandler(
    { siteUrl: `${SITE}/`, tokenSecret: SECRET, now: () => NOW, log },
    ports,
  );
  return { handle, ports, log };
};

const post = (fields: Record<string, string>, init: { origin?: string | null; type?: string } = {}) => {
  const headers = new Headers({ 'content-type': init.type ?? 'application/x-www-form-urlencoded' });
  if (init.origin !== null) headers.set('origin', init.origin ?? SITE);
  return new Request(`https://project.test${UPDATES_FUNCTION_PATH}`, {
    method: 'POST',
    headers,
    body: new URLSearchParams(fields).toString(),
  });
};

const location = (res: Response) => {
  expect(res.status).toBe(303);
  expect(res.headers.get('cache-control')).toBe('no-store');
  return res.headers.get('location');
};

describe('updates handler: subscribe', () => {
  it('sends one localized confirmation e-mail and says "check your e-mail"', async () => {
    const { handle, ports } = setup();
    const res = await handle(post({ intent: 'subscribe', email: '  Player@Example.COM ', locale: 'de' }));
    expect(location(res)).toBe(`${SITE}/de/updates#check-email`);
    expect(ports.claim).toHaveBeenCalledWith('player@example.com');
    const [to, email] = vi.mocked(ports.sendConfirmation).mock.calls[0] as unknown as [
      string,
      { subject: string; text: string },
    ];
    expect(to).toBe('player@example.com');
    expect(email.subject).toBe(confirmationEmailMessages.de.subject);
    const link = email.text.match(/https:\/\/site\.test\/de\/updates\?t=[^\s]+#confirm/)?.[0];
    expect(link).toBeDefined();
    expect(link).not.toContain('player');
  });

  it('honeypot filled: answers like a success, sends and stores nothing', async () => {
    const { handle, ports } = setup();
    const res = await handle(
      post({ intent: 'subscribe', email: 'bot@example.com', locale: 'en', website: 'x' }),
    );
    expect(location(res)).toBe(`${SITE}/updates#check-email`);
    expect(ports.claim).not.toHaveBeenCalled();
    expect(ports.sendConfirmation).not.toHaveBeenCalled();
  });

  it('cooldown: same answer as a success (never reveals a known address), no second e-mail', async () => {
    const { handle, ports } = setup({}, 'cooldown');
    expect(location(await handle(post({ intent: 'subscribe', email: 'p@example.com', locale: 'en' })))).toBe(
      `${SITE}/updates#check-email`,
    );
    expect(ports.sendConfirmation).not.toHaveBeenCalled();
  });

  it('global limit reached: "busy", nothing sent', async () => {
    const { handle, ports } = setup({}, 'busy');
    expect(location(await handle(post({ intent: 'subscribe', email: 'p@example.com', locale: 'fr' })))).toBe(
      `${SITE}/fr/updates#busy`,
    );
    expect(ports.sendConfirmation).not.toHaveBeenCalled();
  });

  it('invalid address or locale: "invalid", nothing claimed', async () => {
    const { handle, ports } = setup();
    expect(location(await handle(post({ intent: 'subscribe', email: 'nope', locale: 'it' })))).toBe(
      `${SITE}/it/updates#invalid`,
    );
    expect(location(await handle(post({ intent: 'subscribe', email: 'p@example.com', locale: 'xx' })))).toBe(
      `${SITE}/updates#invalid`,
    );
    expect(location(await handle(post({ intent: 'other', locale: 'it' })))).toBe(
      `${SITE}/it/updates#invalid`,
    );
    expect(ports.claim).not.toHaveBeenCalled();
  });

  it('a failed send or a failing port: "error", logged by code only', async () => {
    const failing = setup({ sendConfirmation: vi.fn(async () => false) });
    expect(
      location(await failing.handle(post({ intent: 'subscribe', email: 'p@example.com', locale: 'en' }))),
    ).toBe(`${SITE}/updates#error`);
    expect(failing.log).toHaveBeenCalledWith('confirmation_send_failed');
    const throwing = setup({
      claim: vi.fn(async () => {
        throw new Error('db down: p@example.com');
      }),
    });
    expect(
      location(await throwing.handle(post({ intent: 'subscribe', email: 'p@example.com', locale: 'en' }))),
    ).toBe(`${SITE}/updates#error`);
    expect(throwing.log).toHaveBeenCalledWith('unexpected_failure');
    expect(JSON.stringify(throwing.log.mock.calls)).not.toContain('example.com');
  });
});

describe('updates handler: confirm', () => {
  const token = (exp = NOW + 1000, locale: 'es' | 'en' = 'es') =>
    sealToken(SECRET, { email: 'player@example.com', locale, exp });

  it('subscribes the address, records consent and shows "confirmed" in the token’s language', async () => {
    const { handle, ports } = setup();
    const res = await handle(post({ intent: 'confirm', token: await token(), locale: 'en' }));
    expect(location(res)).toBe(`${SITE}/es/updates#confirmed`);
    expect(ports.subscribe).toHaveBeenCalledWith('player@example.com');
    expect(ports.recordConsent).toHaveBeenCalledWith('player@example.com');
  });

  it('expired, tampered or missing token: "expired", nobody subscribed', async () => {
    const { handle, ports } = setup();
    expect(
      location(await handle(post({ intent: 'confirm', token: await token(NOW - 1), locale: 'es' }))),
    ).toBe(`${SITE}/es/updates#expired`);
    expect(location(await handle(post({ intent: 'confirm', token: 'v1.x.y', locale: 'es' })))).toBe(
      `${SITE}/es/updates#expired`,
    );
    expect(location(await handle(post({ intent: 'confirm', locale: 'es' })))).toBe(
      `${SITE}/es/updates#expired`,
    );
    expect(ports.subscribe).not.toHaveBeenCalled();
  });

  it('Resend refuses: "error"; a failed consent record does not undo the subscription', async () => {
    const refused = setup({ subscribe: vi.fn(async () => false) });
    expect(
      location(await refused.handle(post({ intent: 'confirm', token: await token(), locale: 'es' }))),
    ).toBe(`${SITE}/es/updates#error`);
    expect(refused.log).toHaveBeenCalledWith('subscribe_failed');
    const noRecord = setup({
      recordConsent: vi.fn(async () => {
        throw new Error('db');
      }),
    });
    expect(
      location(await noRecord.handle(post({ intent: 'confirm', token: await token(), locale: 'es' }))),
    ).toBe(`${SITE}/es/updates#confirmed`);
    expect(noRecord.log).toHaveBeenCalledWith('consent_record_failed');
  });
});

describe('updates handler: transport', () => {
  const fields = { intent: 'subscribe', email: 'p@example.com', locale: 'en' };

  it('only POST', async () => {
    const res = await setup().handle(new Request(`https://project.test${UPDATES_FUNCTION_PATH}`));
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('POST');
  });

  it('only from the landing origin (form posts always carry Origin)', async () => {
    const { handle, ports } = setup();
    expect((await handle(post(fields, { origin: 'https://evil.test' }))).status).toBe(403);
    expect((await handle(post(fields, { origin: null }))).status).toBe(403);
    expect(ports.claim).not.toHaveBeenCalled();
  });

  it('only form bodies, and small ones', async () => {
    const { handle } = setup();
    expect((await handle(post(fields, { type: 'application/json' }))).status).toBe(415);
    expect((await handle(post({ ...fields, pad: 'x'.repeat(5000) }))).status).toBe(413);
  });
});

describe('contract helpers', () => {
  it('build localized /updates URLs, English unprefixed', () => {
    expect(LOCALES.map(updatesPagePath)).toEqual([
      '/updates',
      '/it/updates',
      '/de/updates',
      '/es/updates',
      '/fr/updates',
    ]);
    expect(updatesStatusUrl('https://site.test/', 'it', 'busy')).toBe('https://site.test/it/updates#busy');
    expect(updatesConfirmUrl('https://site.test', 'en', 'v1.a_b.c-d')).toBe(
      'https://site.test/updates?t=v1.a_b.c-d#confirm',
    );
  });
});

describe('confirmation e-mail', () => {
  it('every language: escaped link, validity in hours, a way out if it was not you', () => {
    for (const locale of LOCALES) {
      const email = renderConfirmationEmail(locale, 'https://site.test/updates?t=a&b="c"#confirm');
      expect(email.html).toContain('href="https://site.test/updates?t=a&amp;b=&quot;c&quot;#confirm"');
      expect(email.html).not.toContain('{hours}');
      expect(email.text).toContain('48');
      expect(email.text).toContain(confirmationEmailMessages[locale].ignore);
      expect(email.html).not.toMatch(/unsubscribe/i); // transactional: no list, nothing to leave
    }
  });
});
