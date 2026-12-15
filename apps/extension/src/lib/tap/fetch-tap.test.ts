import { BridgeEnvelopeSchema } from '@taplens/shared/endstep/bridge';
import { describe, expect, it, vi } from 'vitest';
import { type FetchTapWindow, installFetchTap } from './fetch-tap';

const MATCH = 'https://endstep.cc/api/matches/00000000-0000-4000-8000-000000000001';
const DECK = 'https://endstep.cc/api/decks/00000000-0000-4000-8000-0000000000aa';

const details = {
  formatId: 'Premodern',
  format: 'constructed',
  participants: [{ username: 'opponent-name' }],
  stateFingerprint: 'hidden-hand-hash',
  myDeck: ['Goblin Lackey', 'Goblin Lackey', 'Mountain'],
};

const setup = (body: unknown = details, init: ResponseInit = { status: 200 }) => {
  const posted: Array<{ message: unknown; origin: string }> = [];
  const calls: Array<{ input: unknown; init: unknown; self: unknown }> = [];
  const native = vi.fn(function (this: unknown, input: unknown, requestInit?: unknown) {
    calls.push({ input, init: requestInit, self: this });
    return Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), init));
  });
  const win: FetchTapWindow = {
    fetch: native as unknown as typeof fetch,
    postMessage: (message, origin) => posted.push({ message, origin }),
    location: { origin: 'https://endstep.cc', href: 'https://endstep.cc/game/x' },
  };
  installFetchTap(win);
  return { win, posted, calls, native };
};
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('installFetchTap (MAIN world, passive)', () => {
  it('forwards the page’s request untouched and leaves it an unread body', async () => {
    const { win, calls } = setup();
    const init = { headers: { authorization: 'Bearer secret' } };
    const response = await win.fetch(MATCH, init);
    expect(calls).toEqual([{ input: MATCH, init, self: win }]); // same arguments, same `this`
    expect(await response.json()).toEqual(details); // the page still reads the body
  });

  it('posts only the format and the viewer’s own registered deck from the match details', async () => {
    const { win, posted } = setup();
    await win.fetch(MATCH);
    await settle();
    expect(posted).toHaveLength(1);
    const [{ message, origin }] = posted as [{ message: unknown; origin: string }];
    expect(origin).toBe('https://endstep.cc');
    expect(BridgeEnvelopeSchema.parse(message)).toEqual({
      source: 'taplens:endstep-tap',
      version: 1,
      kind: 'messages',
      messages: [
        { kind: 'match-format', format: 'premodern' },
        {
          kind: 'own-decklist',
          mainboard: [
            { name: 'Goblin Lackey', count: 2 },
            { name: 'Mountain', count: 1 },
          ],
        },
      ],
    });
    expect(JSON.stringify(posted)).not.toMatch(/opponent-name|hidden-hand|secret/);
  });

  it('posts one of the viewer’s saved decks as a deck-library message', async () => {
    const { win, posted } = setup({
      id: '00000000-0000-4000-8000-0000000000aa',
      name: 'Goblins',
      formatId: 'Premodern',
      cards: [{ name: 'Goblin Lackey', quantity: 4 }],
      sideboard: [],
    });
    await win.fetch(new Request(DECK));
    await settle();
    const parsed = BridgeEnvelopeSchema.parse(posted[0]?.message);
    expect(parsed).toMatchObject({ kind: 'deck-library', decks: [{ name: 'Goblins', format: 'premodern' }] });
  });

  it('ignores other routes, other origins, writes, errors and bodies that are not JSON', async () => {
    for (const [input, init, body, status] of [
      ['https://endstep.cc/api/me', undefined, details, 200],
      ['https://evil.example/api/matches/00000000-0000-4000-8000-000000000001', undefined, details, 200],
      [MATCH, { method: 'POST', body: '{}' }, details, 200],
      [MATCH, undefined, details, 500],
      [MATCH, undefined, 'not json', 200],
      [DECK, undefined, { name: 'no id' }, 200],
      [MATCH, undefined, { formatId: 'casual' }, 200],
    ] as const) {
      const { win, posted } = setup(body, { status });
      await win.fetch(input, init);
      await settle();
      expect(posted, String(input)).toEqual([]);
    }
  });

  it('never throws into the page: odd arguments, failed requests and posting failures', async () => {
    const posted = vi.fn(() => {
      throw new Error('window closed');
    });
    const failing = vi.fn(() => Promise.reject(new TypeError('offline')));
    const win: FetchTapWindow = {
      fetch: failing as unknown as typeof fetch,
      postMessage: posted,
      location: { origin: 'https://endstep.cc', href: 'https://endstep.cc/' },
    };
    installFetchTap(win);
    await expect(win.fetch(MATCH)).rejects.toThrow('offline'); // the page sees its own error
    const odd = {
      toString: () => {
        throw new Error('bad url');
      },
    };
    await expect(win.fetch(odd as unknown as string)).rejects.toThrow('offline');
    const { win: ok } = setup();
    Object.assign(ok, { postMessage: posted });
    await ok.fetch(MATCH);
    await settle();
    expect(posted).toHaveBeenCalled();
  });

  it('does nothing on a window without fetch', () => {
    const win = {
      postMessage: () => undefined,
      location: { origin: 'x', href: 'x' },
    } as unknown as FetchTapWindow;
    expect(() => installFetchTap(win)).not.toThrow();
    expect(win.fetch).toBeUndefined();
  });
});
