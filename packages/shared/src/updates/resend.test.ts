import { describe, expect, it, vi } from 'vitest';
import { createResendPorts } from './resend.ts';

type Call = { url: string; method: string; body: unknown; auth: string | null };

/** A fake Resend: answers by "METHOD path" with a status; records every call. */
const fakeResend = (answers: Record<string, number>) => {
  const calls: Call[] = [];
  const fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      method,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      auth: headers.get('authorization'),
    });
    const status = answers[`${method} ${new URL(url).pathname}`] ?? 500;
    return new Response(status === 204 ? null : '{}', { status });
  });
  const ports = createResendPorts({
    apiKey: 're_test_key',
    from: 'TapLens <updates@site.test>',
    segmentId: 'seg-1',
    fetch: fetch as unknown as typeof globalThis.fetch,
  });
  return { ports, calls };
};

const CONTACT = '/contacts/player%40example.com';

describe('Resend ports', () => {
  it('sends the confirmation e-mail from the configured sender, authenticated', async () => {
    const { ports, calls } = fakeResend({ 'POST /emails': 200 });
    expect(
      await ports.sendConfirmation('player@example.com', { subject: 'S', html: '<p>H</p>', text: 'T' }),
    ).toBe(true);
    expect(calls).toEqual([
      {
        url: 'https://api.resend.com/emails',
        method: 'POST',
        auth: 'Bearer re_test_key',
        body: {
          from: 'TapLens <updates@site.test>',
          to: ['player@example.com'],
          subject: 'S',
          html: '<p>H</p>',
          text: 'T',
        },
      },
    ]);
  });

  it('a refused send is false, not a throw', async () => {
    const { ports } = fakeResend({ 'POST /emails': 422 });
    expect(await ports.sendConfirmation('p@example.com', { subject: 'S', html: 'H', text: 'T' })).toBe(false);
  });

  it('new address: one contact, subscribed, in the segment', async () => {
    const { ports, calls } = fakeResend({ [`GET ${CONTACT}`]: 404, 'POST /contacts': 201 });
    expect(await ports.subscribe('player@example.com')).toBe(true);
    expect(calls.map((c) => `${c.method} ${new URL(c.url).pathname}`)).toEqual([
      `GET ${CONTACT}`,
      'POST /contacts',
    ]);
    expect(calls[1]?.body).toEqual({
      email: 'player@example.com',
      unsubscribed: false,
      segments: [{ id: 'seg-1' }],
    });
  });

  it('known address: re-subscribed and added to the segment (already a member is fine)', async () => {
    for (const membership of [201, 409]) {
      const { ports, calls } = fakeResend({
        [`GET ${CONTACT}`]: 200,
        [`PATCH ${CONTACT}`]: 200,
        [`POST ${CONTACT}/segments/seg-1`]: membership,
      });
      expect(await ports.subscribe('player@example.com')).toBe(true);
      expect(calls[1]?.body).toEqual({ unsubscribed: false });
    }
  });

  it('any other failure is false', async () => {
    expect(await fakeResend({ [`GET ${CONTACT}`]: 500 }).ports.subscribe('player@example.com')).toBe(false);
    expect(
      await fakeResend({ [`GET ${CONTACT}`]: 404, 'POST /contacts': 422 }).ports.subscribe(
        'player@example.com',
      ),
    ).toBe(false);
    expect(
      await fakeResend({ [`GET ${CONTACT}`]: 200, [`PATCH ${CONTACT}`]: 500 }).ports.subscribe(
        'player@example.com',
      ),
    ).toBe(false);
    expect(
      await fakeResend({
        [`GET ${CONTACT}`]: 200,
        [`PATCH ${CONTACT}`]: 200,
        [`POST ${CONTACT}/segments/seg-1`]: 422,
      }).ports.subscribe('player@example.com'),
    ).toBe(false);
  });
});
