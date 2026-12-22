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

  it('posts only the format, the viewer’s own registered deck and whether a bot plays (ADR-0060)', async () => {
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
        { kind: 'match-identity', participants: [{ name: 'opponent-name', bot: false }] },
        { kind: 'match-players', vsBot: false },
      ],
    });
    // The participants' usernames cross to the isolated script (ADR-0063); never anything else.
    expect(JSON.stringify(posted)).not.toMatch(/hidden-hand|secret/);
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

describe('installFetchTap: deck list and the reads it asks for (ADR-0026)', () => {
  const A = '00000000-0000-4000-8000-0000000000a1';
  const B = '00000000-0000-4000-8000-0000000000b2';
  const list = [
    { id: A, name: 'Goblins', format: 'constructed', formatId: 'Premodern', cardCount: 75, folderId: 'f2' },
    { id: B, name: 'Highlander', formatId: 'canadian-highlander', cardCount: 100 },
    { id: 'not-a-uuid', name: 'Odd', formatId: 'Modern' },
  ];
  const folders = [
    { id: 'f1', name: 'Paper', parentId: null },
    { id: 'f2', name: 'Premodern', parentId: 'f1' },
  ];
  const deckBody = (id: string) => ({
    id,
    name: id === A ? 'Goblins' : 'Highlander',
    formatId: id === A ? 'Premodern' : 'canadian-highlander',
    folderId: id === A ? 'f2' : null,
    cards: [{ name: 'Goblin Lackey', quantity: 4 }],
    sideboard: [],
    ownerEmail: 'me@example.com',
  });

  /** A page with its own routes, and the message channel back from the isolated script. */
  const page = (status: (url: string) => number = () => 200) => {
    const posted: unknown[] = [];
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    let listener: ((event: MessageEvent) => void) | undefined;
    const win: FetchTapWindow = {
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, init });
        const body = url.endsWith('/api/decks')
          ? list
          : url.endsWith('/api/folders')
            ? folders
            : deckBody(url.split('/').pop() ?? '');
        return new Response(JSON.stringify(body), { status: status(url) });
      }) as typeof fetch,
      postMessage: (message) => posted.push(message),
      addEventListener: (_type, l) => {
        listener = l;
      },
      location: { origin: 'https://endstep.cc', href: 'https://endstep.cc/decks' },
    };
    installFetchTap(win, async () => undefined);
    const ask = (data: unknown, source: unknown = win) => listener?.({ source, data } as MessageEvent);
    return { win, posted, calls, ask };
  };

  it('posts the deck list without cards, with folder paths, UUID ids only', async () => {
    const { win, posted } = page();
    await win.fetch('/api/decks');
    await settle();
    await win.fetch('/api/folders');
    await settle();
    const last = BridgeEnvelopeSchema.parse(posted.at(-1));
    expect(last).toEqual({
      source: 'taplens:endstep-tap',
      version: 1,
      kind: 'deck-index',
      decks: [
        { id: A, name: 'Goblins', format: 'premodern', folder: 'Paper / Premodern', cardCount: 75 },
        { id: B, name: 'Highlander', format: 'other', folder: null, cardCount: 100 },
      ],
    });
  });

  it('reads the decks it is asked for, same origin, cookies only, no header of the page', async () => {
    const { win, posted, calls, ask } = page();
    await win.fetch('/api/folders');
    await settle();
    ask({ source: 'taplens:endstep-tap', version: 1, kind: 'read-decks', ids: [A, B, '../x'] });
    await vi.waitFor(() => expect(posted).toHaveLength(2));
    const reads = calls.slice(1);
    expect(reads.map((c) => c.url)).toEqual([`/api/decks/${A}`, `/api/decks/${B}`]);
    for (const { init } of reads) {
      expect(init).toEqual({
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
    }
    const [first, second] = posted.map((m) => BridgeEnvelopeSchema.parse(m));
    expect(first).toMatchObject({
      kind: 'deck-library',
      decks: [{ name: 'Goblins', folder: 'Paper / Premodern' }],
    });
    expect(second).toMatchObject({ kind: 'deck-library', decks: [{ name: 'Highlander', format: 'other' }] });
    expect(JSON.stringify(posted)).not.toContain('me@example.com');
  });

  it('stops every read at the first refusal (signed out), and ignores requests that are not ours', async () => {
    const { posted, calls, ask } = page((url) => (url.endsWith(A) ? 401 : 200));
    ask({ source: 'taplens:endstep-tap', version: 1, kind: 'read-decks', ids: [A, B] });
    await settle();
    await settle();
    expect(calls.map((c) => c.url)).toEqual([`/api/decks/${A}`]);
    ask({ source: 'taplens:endstep-tap', version: 1, kind: 'read-decks', ids: [B] });
    await settle();
    expect(calls).toHaveLength(1); // stopped until the page is loaded again
    expect(posted).toEqual([]);

    const other = page();
    other.ask({ source: 'taplens:endstep-tap', version: 1, kind: 'read-decks', ids: [A] }, {}); // another window
    other.ask({ source: 'someone-else', version: 1, kind: 'read-decks', ids: [A] });
    other.ask({ source: 'taplens:endstep-tap', version: 2, kind: 'read-decks', ids: [A] });
    other.ask({ source: 'taplens:endstep-tap', version: 1, kind: 'read-decks', ids: 'all' });
    other.ask(null);
    await settle();
    expect(other.calls).toEqual([]);
  });
});

describe('installFetchTap: the deck selected to play (ADR-0030)', () => {
  const PICKED = '00000000-0000-4000-8000-0000000000bb';
  const SEAT = 'https://endstep.cc/api/lobbies/00000000-0000-4000-8000-000000000003/seat';

  it('posts only the id of the deck in a seat, queue or quick-play request; the page’s request is untouched', async () => {
    const { win, posted, calls } = setup({ ok: true });
    const init = { method: 'POST', body: JSON.stringify({ deckId: PICKED, password: 'lobby-secret', x: 1 }) };
    await win.fetch(SEAT, init);
    await win.fetch('/api/queue', { method: 'put', body: JSON.stringify({ deckId: PICKED }) });
    await settle();
    expect(calls[0]).toEqual({ input: SEAT, init, self: win });
    const envelopes = posted.map((p) => BridgeEnvelopeSchema.parse(p.message));
    expect(envelopes).toEqual([
      { source: 'taplens:endstep-tap', version: 1, kind: 'deck-selected', id: PICKED },
      { source: 'taplens:endstep-tap', version: 1, kind: 'deck-selected', id: PICKED },
    ]);
    expect(JSON.stringify(posted)).not.toMatch(/lobby-secret/);
  });

  it('ignores GET, other origins, deck management, oversized, invalid or non-JSON bodies', async () => {
    const body = JSON.stringify({ deckId: PICKED });
    for (const [input, init] of [
      [SEAT, { body }], // GET
      ['https://evil.example/api/queue', { method: 'POST', body }],
      [`https://endstep.cc/api/decks/${PICKED}`, { method: 'PUT', body }],
      ['https://endstep.cc/api/decks', { method: 'POST', body }],
      ['https://endstep.cc/api/folders/x', { method: 'PATCH', body }],
      [SEAT, { method: 'POST', body: JSON.stringify({ deckId: PICKED, pad: 'x'.repeat(5000) }) }],
      [SEAT, { method: 'POST', body: JSON.stringify({ deckId: 'not-a-deck-id' }) }],
      [SEAT, { method: 'POST', body: JSON.stringify({ nested: { deckId: PICKED } }) }],
      [SEAT, { method: 'POST', body: JSON.stringify([{ deckId: PICKED }]) }],
      [SEAT, { method: 'POST', body: '{"deckId": broken' }],
      [SEAT, { method: 'POST', body: new URLSearchParams({ deckId: PICKED }) }],
    ] as const) {
      const { win, posted } = setup({ ok: true });
      await expect(win.fetch(input, init as RequestInit)).resolves.toBeInstanceOf(Response);
      await settle();
      expect(posted, `${String(input)} ${JSON.stringify(init).slice(0, 60)}`).toEqual([]);
    }
  });

  it('reads the player’s history pages and, when asked, the next one as the client asks it (ADR-0063)', async () => {
    const history = {
      matches: [
        {
          id: 'h-1',
          createdAt: '2026-12-20T20:00:00Z',
          result: 'won',
          formatId: 'Pauper',
          stakes: 'casual',
          opponent: { username: 'Malpelo96', userId: 'u-9' },
        },
      ],
      nextCursor: 'cursor-2',
    };
    const posted: unknown[] = [];
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    let listener: ((event: MessageEvent) => void) | undefined;
    const win: FetchTapWindow = {
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(input), init });
        return new Response(JSON.stringify(history), { status: 200 });
      }) as typeof fetch,
      postMessage: (message) => posted.push(message),
      addEventListener: (_type, l) => {
        listener = l;
      },
      location: { origin: 'https://endstep.cc', href: 'https://endstep.cc/history' },
    };
    installFetchTap(win, async () => undefined);
    const init = { headers: { Authorization: 'page-own-token' }, credentials: 'include' as const };
    await win.fetch('https://endstep.cc/api/me/matches?limit=25', init);
    await settle();
    expect(posted).toEqual([
      {
        source: 'taplens:endstep-tap',
        version: 1,
        kind: 'history-page',
        rows: [
          {
            id: 'h-1',
            startedAt: '2026-12-20T20:00:00.000Z',
            result: 'win',
            format: 'pauper',
            ranked: false,
            opponent: 'Malpelo96',
          },
        ],
        next: 'cursor-2',
      },
    ]);
    expect(JSON.stringify(posted)).not.toMatch(/u-9|page-own-token/);
    listener?.({
      source: win,
      data: { source: 'taplens:endstep-tap', version: 1, kind: 'history-next', cursor: 'cursor-2' },
    } as unknown as MessageEvent);
    await settle();
    expect(calls.at(-1)?.url).toBe('https://endstep.cc/api/me/matches?limit=25&before=cursor-2');
    // The page's own options, handed back to its own fetch untouched (never read or moved out).
    expect(calls.at(-1)?.init).toMatchObject({ headers: { Authorization: 'page-own-token' }, signal: null });
    // Not ours, or no history request seen yet: nothing asked.
    listener?.({
      source: null,
      data: { source: 'taplens:endstep-tap', version: 1, kind: 'history-next', cursor: 'x' },
    } as unknown as MessageEvent);
    await settle();
    expect(calls).toHaveLength(2);
  });

  it('reads the player’s own standing when asked: cookies only, numbers only back (ADR-0063)', async () => {
    const posted: unknown[] = [];
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    let listener: ((event: MessageEvent) => void) | undefined;
    const win: FetchTapWindow = {
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(input), init });
        return new Response(
          JSON.stringify({ username: 'Viewer', ladders: [{ formatId: 'Pauper', score: 1611 }] }),
          {
            status: 200,
          },
        );
      }) as typeof fetch,
      postMessage: (message) => posted.push(message),
      addEventListener: (_type, l) => {
        listener = l;
      },
      location: { origin: 'https://endstep.cc', href: 'https://endstep.cc/game/x' },
    };
    installFetchTap(win, async () => undefined);
    listener?.({
      source: win,
      data: { source: 'taplens:endstep-tap', version: 1, kind: 'read-rating', username: 'Viewer Name' },
    } as unknown as MessageEvent);
    await vi.waitFor(() => expect(posted).toHaveLength(1));
    expect(calls).toEqual([
      {
        url: '/api/ranked/players?username=Viewer%20Name',
        init: { method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' } },
      },
    ]);
    expect(posted).toEqual([
      {
        source: 'taplens:endstep-tap',
        version: 1,
        kind: 'ladders',
        ladders: [{ format: 'pauper', rating: 1611 }],
      },
    ]);
  });
});
