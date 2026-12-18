import { type MetagameCatalogue, MetagameCatalogueSchema, MetagameClassifier } from '@taplens/shared';
import {
  COMMANDER_ONLY_WEIGHT,
  LIVE_ARCHETYPES_PER_FORMAT,
  LIVE_KEY_CARD_WEIGHT,
} from '@taplens/shared/metagame/endstep';
import seed from '@taplens/shared/metagame/seed-catalogue.json' with { type: 'json' };
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import {
  EndstepMetagameSync,
  LIVE_REVISION,
  type LiveCache,
  MAX_AGE_MS,
  MAX_MISSES,
  MAX_PAUSES,
  MAX_REQUESTS,
  PAUSE_MS,
  RUN_INTERVAL_MS,
} from './endstep-metagame-sync';

const catalogue: MetagameCatalogue = MetagameCatalogueSchema.parse(seed);
const T0 = Date.UTC(2026, 11, 15, 12);

const formatsBody = (premodern = 76, only?: readonly string[]) => ({
  formats: [
    { formatId: 'Premodern', derivationVersion: premodern, registrations: 166125 },
    { formatId: 'Pauper', derivationVersion: 68, registrations: 577670 },
    { formatId: 'Modern', derivationVersion: 75, registrations: 158261 },
  ].filter((f) => !only || only.includes(f.formatId)),
});
const ARCH: Record<string, Array<[string, string[]]>> = {
  Premodern: [
    ['uw-control-1', ['Swords to Plowshares', 'Counterspell', 'Exalted Angel', 'Brainstorm']],
    ['goblins-2', ['Goblin Lackey', 'Goblin Matron', 'Goblin Ringleader']],
    ['elves-3', ['Llanowar Elves', 'Priest of Titania', 'Quirion Ranger']],
  ],
  Pauper: [
    ['dimir-control-4', ['Counterspell', 'Snuff Out', 'Cast Down']],
    ['affinity-5', ['Myr Enforcer', 'Thoughtcast', 'Frogmite']],
    ['red-madness-6', ['Fireblast', 'Kitchen Imp', 'Voldaren Epicure']],
  ],
};
const title = (slug: string) =>
  slug
    .replace(/-\d+$/, '')
    .split('-')
    .map((w) => (w.length <= 2 ? w.toUpperCase() : w[0]?.toUpperCase() + w.slice(1)))
    .join(' ');

/**
 * A fake of the client's public API: routes by URL, counts requests, optional overrides. Decks are
 * listed in the rated population (pages of 50); the casual one is empty unless `casual` lists some.
 */
const api = (
  options: {
    premodern?: number;
    only?: readonly string[];
    casual?: Record<string, Array<[string, string[]]>>;
    remaining?: (n: number) => number;
    status?: (url: string) => number;
    throwOn?: (url: string) => boolean;
  } = {},
) => {
  const urls: string[] = [];
  const inits: RequestInit[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    urls.push(url);
    if (init) inits.push(init);
    if (options.throwOn?.(url)) throw new TypeError('Failed to fetch');
    const status = options.status?.(url) ?? 200;
    const headers = { 'x-ratelimit-remaining': String(options.remaining?.(urls.length) ?? 290) };
    let body: unknown = {};
    const m = /metagame\/v1\/([^/]+)\/decks(?:\/([^/?]+)\/cards)?/.exec(url);
    const lists = url.includes('population=casual') ? (options.casual ?? {}) : ARCH;
    const page = Number(/[?&]page=(\d+)/.exec(url)?.[1] ?? 1);
    if (url.endsWith('/formats')) body = formatsBody(options.premodern, options.only);
    else if (m?.[2]) {
      const [, cards = []] = lists[decodeURIComponent(m[1] ?? '')]?.find(([slug]) => slug === m[2]) ?? [];
      body = { cards: { items: cards.map((name) => ({ name, playRate: { rate: 0.9 } })) } };
    } else if (m) {
      body = {
        decks: {
          items: (lists[decodeURIComponent(m[1] ?? '')] ?? [])
            .map(([slug], i) => ({ slug, name: title(slug), share: { rate: 0.3 - i / 1000 } }))
            .slice((page - 1) * 50, page * 50),
        },
      };
    }
    return new Response(JSON.stringify(body), { status, headers });
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, urls, inits };
};

const casual = (url: string) => url.includes('population=casual');

const memory = (initial: unknown = null) => {
  let value = initial;
  return {
    getValue: vi.fn(async () => value),
    setValue: vi.fn(async (v: LiveCache) => {
      value = v;
    }),
    get value() {
      return value as LiveCache | null;
    },
  };
};

describe('EndstepMetagameSync', () => {
  it('reads every format, the player’s first, without cookies, and puts the live lists in place', async () => {
    const storage = memory();
    const { fetch, urls, inits } = api();
    const sync = new EndstepMetagameSync({
      storage,
      fetch,
      now: () => T0,
      priority: async () => ['premodern'],
    });
    expect(await sync.refresh()).toEqual({ status: 'done', updated: ['premodern', 'pauper'], pending: 0 });
    expect(urls[1]).toContain('/Premodern/decks?'); // the player's format before the most played one
    // Per format: a rated and a casual list page (ADR-0054), then 3 card lists; Modern: no archetypes.
    expect(urls).toHaveLength(1 + 2 * (2 + 3) + 2);
    expect(urls.filter((u) => u.includes('/decks?')).every((u) => /population=(rated|casual)/.test(u))).toBe(
      true,
    );
    expect(urls.filter((u) => u.includes('/cards')).every((u) => u.includes('population=rated'))).toBe(true);
    expect(inits.every((i) => i.credentials === 'omit' && i.referrerPolicy === 'no-referrer')).toBe(true);

    const merged = await sync.apply(catalogue);
    expect(merged.formats.premodern?.map((a) => a.name)).toEqual(['UW Control', 'Goblins', 'Elves']);
    expect(merged.formats.pauper?.[0]?.id).toBe('pauper-dimir-control');
    expect(merged.formats.modern).toEqual(catalogue.formats.modern);
    expect(await sync.apply(catalogue)).toBe(merged); // memoised while nothing changes
  });

  it('reads Standard and Pioneer from casual play, the only play they have on the client (ADR-0054)', async () => {
    const original = { ...ARCH };
    onTestFinished(() => {
      for (const key of Object.keys(ARCH)) delete ARCH[key];
      Object.assign(ARCH, original);
    });
    const standard: Array<[string, string[]]> = [
      ['azorius-momo-1', ['Sage of the Skies', 'Momo, Friendly Flier', 'Stormchaser Talent']],
      ['mono-red-2', ['Monastery Swiftspear', 'Burst Lightning', 'Heartfire Hero']],
      ['golgari-3', ['Mosswood Dreadknight', 'Cut Down', 'Llanowar Elves']],
    ];
    const urls: string[] = [];
    const base = api({ casual: { Standard: standard } });
    const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      urls.push(String(input));
      return String(input).endsWith('/formats')
        ? new Response(
            JSON.stringify({
              formats: [
                { formatId: 'Standard', derivationVersion: 73, hasRatedPlay: false, registrations: 13751 },
              ],
            }),
            { status: 200, headers: { 'x-ratelimit-remaining': '290' } },
          )
        : base.fetch(input, init);
    }) as typeof globalThis.fetch;
    const sync = new EndstepMetagameSync({ storage: memory(), fetch, now: () => T0 });
    expect(await sync.refresh()).toEqual({ status: 'done', updated: ['standard'], pending: 0 });
    // No rated page asked for: the client has none for Standard.
    expect(urls.filter((u) => u.includes('/decks?'))).toEqual([expect.stringContaining('population=casual')]);
    expect(urls.filter((u) => u.includes('/cards')).every((u) => u.includes('population=casual'))).toBe(true);
    const merged = await sync.apply(catalogue);
    expect(merged.formats.standard?.map((a) => a.name)).toEqual(['Azorius Momo', 'Mono Red', 'Golgari']);
    expect(merged.formats.standard?.[1]?.signature.map((c) => c.name)).toContain('Heartfire Hero');
  });

  it('merges rated and casual play: decks of either, each card list from its main population', async () => {
    const original = { ...ARCH };
    onTestFinished(() => {
      for (const key of Object.keys(ARCH)) delete ARCH[key];
      Object.assign(ARCH, original);
    });
    // Pauper: two decks rated, one more listed in casual play only.
    const { fetch, urls } = api({
      only: ['Pauper'],
      casual: { Pauper: [['spy-combo-9', ['Balustrade Spy', 'Lotleth Giant', 'Land Grant']]] },
    });
    const storage = memory();
    const sync = new EndstepMetagameSync({ storage, fetch, now: () => T0 });
    expect(await sync.refresh()).toEqual({ status: 'done', updated: ['pauper'], pending: 0 });
    const names = (await sync.apply(catalogue)).formats.pauper?.map((a) => a.name) ?? [];
    expect(names).toEqual(expect.arrayContaining(['Dimir Control', 'Affinity', 'Red Madness', 'Spy Combo']));
    expect(urls.find((u) => u.includes('/spy-combo-9/cards'))).toContain('population=casual');
    expect(urls.find((u) => u.includes('/affinity-5/cards'))).toContain('population=rated');
    expect(storage.value?.formats.pauper?.revision).toBe(LIVE_REVISION);
  });

  it('runs at most once an hour and re-reads only changed or old formats', async () => {
    const storage = memory();
    const first = api();
    let now = T0;
    const sync = new EndstepMetagameSync({ storage, fetch: first.fetch, now: () => now });
    await sync.refresh();
    expect(await sync.refresh()).toEqual({ status: 'skipped' });

    now = T0 + RUN_INTERVAL_MS;
    const second = api({ premodern: 77 }); // Premodern was rebuilt on the client
    const again = new EndstepMetagameSync({ storage, fetch: second.fetch, now: () => now });
    expect(await again.refresh()).toEqual({ status: 'done', updated: ['premodern'], pending: 0 });

    now = T0 + MAX_AGE_MS + 1;
    const third = api({ premodern: 77 });
    const later = new EndstepMetagameSync({ storage, fetch: third.fetch, now: () => now });
    expect(await later.refresh({ force: true })).toMatchObject({ updated: ['pauper'] }); // a week old
  });

  it('pauses while the client’s rate-limit window is low, then goes on: one complete run (ADR-0049)', async () => {
    const storage = memory();
    const sleep = vi.fn(async (_ms: number) => undefined);
    // Low for three responses, then refilled (the window slides: ~5 requests a second come back).
    const { fetch } = api({ remaining: (n) => (n >= 3 && n <= 5 ? 100 : 290) });
    const sync = new EndstepMetagameSync({ storage, fetch, now: () => T0, sleep });
    expect(await sync.refresh()).toEqual({ status: 'done', updated: ['pauper', 'premodern'], pending: 0 });
    expect(sleep).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledWith(PAUSE_MS);
  });

  it('stops after MAX_PAUSES when the window never refills, keeps what it read, and waits the hour', async () => {
    const storage = memory();
    const sleep = vi.fn(async (_ms: number) => undefined);
    const { fetch, urls } = api({ remaining: () => 100, only: ['Premodern', 'Pauper'] });
    const sync = new EndstepMetagameSync({ storage, fetch, now: () => T0, sleep });
    // Two formats need 11 requests: every one of them pauses, none past MAX_PAUSES.
    expect(1 + 2 * (2 + 3)).toBeLessThanOrEqual(MAX_PAUSES);
    expect(await sync.refresh()).toMatchObject({ status: 'done' });
    expect(sleep).toHaveBeenCalledTimes(urls.length);

    const tight = memory();
    const fewer = api({ remaining: () => 100 });
    const many = Array.from({ length: 40 }, (_, i) => [`a${i}-${i}`, ['X', 'Y', 'Z']] as [string, string[]]);
    const original = { ...ARCH };
    onTestFinished(() => {
      for (const key of Object.keys(ARCH)) delete ARCH[key];
      Object.assign(ARCH, original);
    });
    ARCH.Pauper = many;
    const stopped = new EndstepMetagameSync({ storage: tight, fetch: fewer.fetch, now: () => T0, sleep });
    expect(await stopped.refresh()).toEqual({ status: 'failed', reason: 'rate-limited' });
    expect(fewer.urls.length).toBeLessThanOrEqual(MAX_PAUSES + 1 + 1); // + the second worker's request
    expect(tight.value).toMatchObject({ checkedAt: T0, formats: {} });
    expect(tight.value?.startedAt).toBeUndefined();
  });

  it('keeps the last good copy on a 429, a server error, a network error or garbage', async () => {
    const storage = memory();
    await new EndstepMetagameSync({ storage, fetch: api().fetch, now: () => T0 }).refresh();
    const good = storage.value?.formats;
    for (const fake of [
      api({ premodern: 99, status: (u) => (u.includes('/decks') ? 429 : 200) }),
      api({ premodern: 99, status: (u) => (u.includes('/decks') ? 500 : 200) }),
      api({ premodern: 99, throwOn: (u) => u.includes('/decks') }),
      api({ status: (u) => (u.endsWith('/formats') ? 200 : 200), premodern: 99, remaining: () => 290 }),
    ]) {
      const sync = new EndstepMetagameSync({
        storage,
        fetch: fake.fetch,
        now: () => T0 + 2 * RUN_INTERVAL_MS,
      });
      const result = await sync.refresh({ force: true });
      expect(['failed', 'done']).toContain(result.status);
      expect(storage.value?.formats.pauper).toEqual(good?.pauper);
    }
    const broken = new EndstepMetagameSync({
      storage,
      fetch: (async () => new Response('not json')) as unknown as typeof fetch,
      now: () => T0 + 3 * RUN_INTERVAL_MS,
    });
    expect(await broken.refresh()).toEqual({ status: 'failed', reason: 'invalid' });
    expect(storage.value?.formats.premodern?.archetypes.length).toBeGreaterThanOrEqual(3);
  });

  it('skips archetypes the client withholds (4xx) and a format left with too few', async () => {
    const storage = memory();
    const { fetch } = api({ status: (u) => (u.includes('/Pauper/decks/') ? 404 : 200) });
    const sync = new EndstepMetagameSync({ storage, fetch, now: () => T0 });
    expect(await sync.refresh()).toEqual({ status: 'done', updated: ['premodern'], pending: 0 });
    expect((await sync.apply(catalogue)).formats.pauper).toEqual(catalogue.formats.pauper);
  });

  it('skips a card list that times out or fails (an uncached list the client builds slowly), up to MAX_MISSES', async () => {
    // Live 2026-12-17: one card list over the 10 s timeout ended the whole run, zero formats for an hour.
    const original = { ...ARCH };
    onTestFinished(() => {
      for (const key of Object.keys(ARCH)) delete ARCH[key];
      Object.assign(ARCH, original);
    });
    ARCH.Premodern = [
      ...(ARCH.Premodern ?? []),
      ['burn-4', ['Ball Lightning', 'Fireblast', 'Cursed Scroll']],
    ];
    const storage = memory();
    const { fetch } = api({ throwOn: (u) => u.includes('/Premodern/decks/goblins-2/') });
    expect(await new EndstepMetagameSync({ storage, fetch, now: () => T0 }).refresh()).toEqual({
      status: 'done',
      updated: ['pauper', 'premodern'],
      pending: 0,
    });
    expect(storage.value?.formats.premodern?.archetypes.map((a) => a.name)).toEqual([
      'UW Control',
      'Elves',
      'Burn',
    ]);

    // A 5xx counts the same; past MAX_MISSES the client is struggling: the run backs off (the hour).
    const failing = memory();
    const all = api({ status: (u) => (u.includes('/cards') ? 500 : 200) });
    expect(
      await new EndstepMetagameSync({ storage: failing, fetch: all.fetch, now: () => T0 }).refresh(),
    ).toEqual({
      status: 'failed',
      reason: 'http',
    });
    expect(all.urls.filter((u) => u.includes('/cards')).length).toBeLessThanOrEqual(MAX_MISSES + 2);
    expect(failing.value).toMatchObject({ checkedAt: T0 });
  });

  it('makes a keep-alive call around each request, so a slow run outlives the worker’s idle stop', async () => {
    const keepAlive = vi.fn();
    const { fetch, urls } = api();
    await new EndstepMetagameSync({ storage: memory(), fetch, now: () => T0, keepAlive }).refresh();
    expect(keepAlive).toHaveBeenCalledTimes(2 * urls.length);
  });

  it('reads every format in one run; only past MAX_REQUESTS does the rest wait for the next', async () => {
    const ids = [
      'Pauper',
      'Premodern',
      'Modern',
      'Legacy',
      'Vintage',
      'Standard',
      'Pioneer',
      'Historic',
      'Timeless',
      'Alchemy',
      'duel-commander',
      'Brawl',
      'Penny',
      'Limited',
    ];
    // 50 decks: per format a full rated page, an empty second one, an empty casual page, 40 card lists.
    const many = Array.from({ length: 50 }, (_, i) => [`a${i}-${i}`, ['X', 'Y', 'Z']] as [string, string[]]);
    const original = { ...ARCH };
    onTestFinished(() => {
      for (const key of Object.keys(ARCH)) delete ARCH[key];
      Object.assign(ARCH, original);
    });
    for (const id of ids) ARCH[id] = many;
    const base = api();
    const fetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith('/formats')
        ? new Response(
            JSON.stringify({
              formats: ids.map((formatId, i) => ({
                formatId,
                derivationVersion: 1,
                registrations: 1000 - i,
              })),
            }),
            { status: 200, headers: { 'x-ratelimit-remaining': '290' } },
          )
        : base.fetch(input, init)) as typeof globalThis.fetch;
    const storage = memory();
    const result = await new EndstepMetagameSync({ storage, fetch, now: () => T0 }).refresh();
    const perFormat = 3 + LIVE_ARCHETYPES_PER_FORMAT;
    const fits = Math.floor((MAX_REQUESTS - 1) / perFormat);
    expect(fits).toBeLessThan(ids.length); // 1 + 14 × 43 = 603 > MAX_REQUESTS
    expect(base.urls.length + 1).toBeLessThanOrEqual(MAX_REQUESTS);
    expect(result).toMatchObject({ status: 'done', pending: ids.length - fits });
    expect(result.status === 'done' && result.updated).toHaveLength(fits);
    // The rest waits for the next run, an hour later at the soonest (the privacy policy's promise).
    const soon = new EndstepMetagameSync({ storage, fetch, now: () => T0 + RUN_INTERVAL_MS - 1 });
    expect(await soon.refresh()).toEqual({ status: 'skipped' });
  });

  it('retries a run its service worker never finished (stopped mid-run) at once, in the next worker', async () => {
    // Regression (2026-12-17, twice): a worker stopped 1–3 s into a run (extension reloaded, then
    // stopped while idle) left startedAt and no formats; a 2-minute guard then made the next popup do
    // nothing. One background worker exists at a time and a run of the live one is `inflight`, so a
    // startedAt the next worker finds is always a dead run.
    const storage = memory();
    const hanging = vi.fn(() => new Promise<Response>(() => undefined)) as unknown as typeof fetch;
    void new EndstepMetagameSync({ storage, fetch: hanging, now: () => T0 }).refresh();
    await vi.waitFor(() => expect(hanging).toHaveBeenCalled());
    expect(storage.value).toMatchObject({ checkedAt: 0, startedAt: T0, formats: {} });

    const next = new EndstepMetagameSync({ storage, fetch: api().fetch, now: () => T0 + 1000 });
    expect(await next.refresh()).toEqual({
      status: 'done',
      updated: ['pauper', 'premodern'],
      pending: 0,
      unfinished: true,
    });
    expect(storage.value?.startedAt).toBeUndefined();
    expect(storage.value?.checkedAt).toBe(T0 + 1000);
    // Finished: hourly again.
    expect(await next.refresh()).toEqual({ status: 'skipped' });
  });

  it('never starts a second run in the same worker while one is in progress', async () => {
    const storage = memory();
    const { fetch, urls } = api();
    const sync = new EndstepMetagameSync({ storage, fetch, now: () => T0 });
    const [a, b] = await Promise.all([sync.refresh(), sync.refresh()]);
    expect(a).toEqual(b);
    expect(urls.filter((u) => u.endsWith('/formats'))).toHaveLength(1);
  });

  it('a run that ends in a failure still waits the hour (the client asked us to back off, or is down)', async () => {
    const storage = memory();
    await new EndstepMetagameSync({
      storage,
      fetch: api({ status: () => 503 }).fetch,
      now: () => T0,
    }).refresh();
    expect(storage.value?.checkedAt).toBe(T0);
    expect(storage.value?.startedAt).toBeUndefined();
    const soon = new EndstepMetagameSync({
      storage,
      fetch: api().fetch,
      now: () => T0 + RUN_INTERVAL_MS - 1,
    });
    expect(await soon.refresh()).toEqual({ status: 'skipped' });
  });

  it('ignores a corrupt cache and never throws from a failing storage', async () => {
    const storage = memory({ checkedAt: 'x', formats: 3 });
    storage.setValue.mockRejectedValue(new Error('QuotaExceededError'));
    const sync = new EndstepMetagameSync({ storage, fetch: api().fetch, now: () => T0 });
    expect(await sync.apply(catalogue)).toBe(catalogue);
    expect((await sync.refresh()).status).toBe('done');
    const priorityFails = new EndstepMetagameSync({
      storage: memory(),
      fetch: api().fetch,
      now: () => T0,
      priority: () => Promise.reject(new Error('db closed')),
    });
    expect((await priorityFails.refresh()).status).toBe('done');
  });
});

describe('EndstepMetagameSync — Duel Commander decks named by their commander (ADR-0046)', () => {
  const decks = [
    ['sultai-tasigur-1', 'Sultai Tasigur, the Golden Fang', ['Tasigur, the Golden Fang']],
    [
      'jeskai-kraum-yoshimaru-2',
      'Jeskai Kraum / Yoshimaru',
      ["Kraum, Ludevic's Opus", 'Yoshimaru, Ever Faithful'],
    ],
    ['rakdos-deadpool-3', 'Rakdos Deadpool, Trading Card', ['Deadpool, Trading Card']],
  ] as const;
  /** The client's API: the 99 lists shared staples only, the deck list names the commanders. */
  const commanderApi = (keyCards = true) => {
    const urls: string[] = [];
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      const body = url.endsWith('/formats')
        ? { formats: [{ formatId: 'duel-commander', derivationVersion: 78, registrations: 119630 }] }
        : url.includes('/cards')
          ? {
              cards: {
                items: ['Command Tower', 'Polluted Delta', 'Brainstorm'].map((name) => ({
                  name,
                  playRate: { rate: 1 },
                })),
              },
            }
          : {
              decks: {
                items: decks.map(([slug, name, commanders], i) => ({
                  slug,
                  name,
                  share: { rate: 0.05 - i / 100 },
                  ...(keyCards ? { keyCards: commanders } : {}),
                })),
              },
            };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'x-ratelimit-remaining': '290' } });
    });
    return { fetch: fetch as unknown as typeof globalThis.fetch, urls };
  };

  it('keeps each deck’s commanders, and recognises the opponent by the commander alone', async () => {
    const storage = memory();
    const sync = new EndstepMetagameSync({ storage, fetch: commanderApi().fetch, now: () => T0 });
    await sync.refresh();
    const merged = await sync.apply(catalogue);
    expect(merged.formats.commander?.map((a) => a.commanders)).toEqual(decks.map(([, , c]) => c));
    const [top] = new MetagameClassifier(merged).estimate(['Tasigur, the Golden Fang'], 1, {
      format: 'commander',
    });
    expect(top?.name).toBe('Sultai Tasigur, the Golden Fang');
  });

  it('reads a format saved by an older revision once more (ADR-0048), then waits as usual', async () => {
    const storage = memory();
    await new EndstepMetagameSync({ storage, fetch: commanderApi(false).fetch, now: () => T0 }).refresh();
    expect(storage.value?.formats.commander?.revision).toBe(LIVE_REVISION);
    expect(storage.value?.formats.commander?.archetypes.some((a) => a.commanders)).toBe(false);
    // As an older version saved it: no revision.
    const { revision: _, ...old } = storage.value?.formats.commander ?? ({} as never);
    await storage.setValue({ checkedAt: T0, formats: { commander: old } });

    // Same derivation version, an hour later: read again only because of the revision.
    const again = commanderApi();
    const later = T0 + RUN_INTERVAL_MS;
    await new EndstepMetagameSync({ storage, fetch: again.fetch, now: () => later }).refresh();
    expect(again.urls.some((u) => u.includes('/duel-commander/decks?'))).toBe(true);
    expect(storage.value?.formats.commander?.archetypes[0]?.commanders).toEqual(['Tasigur, the Golden Fang']);

    const third = commanderApi();
    await new EndstepMetagameSync({
      storage,
      fetch: third.fetch,
      now: () => later + RUN_INTERVAL_MS,
    }).refresh();
    expect(third.urls).toHaveLength(1); // the formats list only: nothing changed
  });

  it('lists every deck of a 60-card format too: card lists for the first 40, the rest by their key cards (ADR-0051)', async () => {
    const total = 120;
    const urls: string[] = [];
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      const page = Number(/[?&]page=(\d+)/.exec(url)?.[1] ?? 1);
      const body = url.endsWith('/formats')
        ? { formats: [{ formatId: 'Pauper', derivationVersion: 68, registrations: 582488 }] }
        : url.includes('/cards')
          ? {
              cards: {
                items: ['Counterspell', 'Snuff Out', 'Cast Down'].map((name) => ({
                  name,
                  playRate: { rate: 1 },
                })),
              },
            }
          : {
              decks: {
                items: Array.from(
                  { length: casual(url) ? 0 : Math.max(0, Math.min(50, total - (page - 1) * 50)) },
                  (_, i) => {
                    const n = (page - 1) * 50 + i;
                    return {
                      slug: `p-${n}`,
                      name: `Pauper ${n}`,
                      share: { rate: 0.5 / (n + 1) },
                      keyCards: [`Key ${n}`, 'Island'],
                    };
                  },
                ),
              },
            };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'x-ratelimit-remaining': '290' } });
    });
    const storage = memory();
    const sync = new EndstepMetagameSync({
      storage,
      fetch: fetch as unknown as typeof globalThis.fetch,
      now: () => T0,
    });
    expect(await sync.refresh()).toEqual({ status: 'done', updated: ['pauper'], pending: 0 });
    expect(urls.filter((u) => u.includes('/decks?'))).toHaveLength(3 + 1); // + the empty casual page
    expect(urls.filter((u) => u.includes('/cards'))).toHaveLength(LIVE_ARCHETYPES_PER_FORMAT);
    const list = (await sync.apply(catalogue)).formats.pauper ?? [];
    expect(list).toHaveLength(total);
    expect(list[100]).toMatchObject({
      name: 'Pauper 100',
      signature: [{ name: 'Key 100', weight: LIVE_KEY_CARD_WEIGHT }],
    });
    expect(list[100]?.commanders).toBeUndefined();
    expect(storage.value?.formats.pauper?.revision).toBe(LIVE_REVISION);
  });

  it('lists every deck by its commander(s): card lists for the first ones, a page of 50 per request', async () => {
    const total = 120;
    const urls: string[] = [];
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      const page = Number(/[?&]page=(\d+)/.exec(url)?.[1] ?? 1);
      const body = url.endsWith('/formats')
        ? { formats: [{ formatId: 'duel-commander', derivationVersion: 78, registrations: 119630 }] }
        : url.includes('/cards')
          ? {
              cards: {
                items: ['Sol Ring', 'Arcane Signet', 'Command Tower'].map((name) => ({
                  name,
                  playRate: { rate: 1 },
                })),
              },
            }
          : {
              decks: {
                items: Array.from(
                  { length: casual(url) ? 0 : Math.max(0, Math.min(50, total - (page - 1) * 50)) },
                  (_, i) => {
                    const n = (page - 1) * 50 + i;
                    return {
                      slug: `c-${n}`,
                      name: `Commander ${n}`,
                      share: { rate: 0.5 / (n + 1) },
                      keyCards: [`Leader ${n}`],
                    };
                  },
                ),
              },
            };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'x-ratelimit-remaining': '290' } });
    });
    const storage = memory();
    const sync = new EndstepMetagameSync({
      storage,
      fetch: fetch as unknown as typeof globalThis.fetch,
      now: () => T0,
    });
    expect(await sync.refresh()).toEqual({ status: 'done', updated: ['commander'], pending: 0 });
    // formats + 3 rated list pages (50, 50, 20: the short one is the last) + 1 empty casual page
    // + 40 card lists.
    expect(urls.filter((u) => u.includes('/decks?'))).toHaveLength(3 + 1);
    expect(urls.filter((u) => u.includes('/cards'))).toHaveLength(LIVE_ARCHETYPES_PER_FORMAT);
    expect(urls).toHaveLength(1 + 3 + 1 + LIVE_ARCHETYPES_PER_FORMAT);

    const merged = await sync.apply(catalogue);
    expect(MetagameCatalogueSchema.safeParse(merged).success).toBe(true); // the dashboard validates it
    const list = merged.formats.commander ?? [];
    expect(list).toHaveLength(total);
    expect(list[0]?.signature.length).toBeGreaterThan(1);
    expect(list[100]?.signature).toEqual([{ name: 'Leader 100', weight: COMMANDER_ONLY_WEIGHT }]);
    const classifier = new MetagameClassifier(merged);
    // The commander seen names the deck, past the first 40 too.
    expect(classifier.estimate([], 1, { format: 'commander', commanders: ['Leader 100'] })[0]).toMatchObject({
      name: 'Commander 100',
      confidence: 1,
    });
    // A commander-only deck is never guessed from the card alone, played in another deck.
    expect(classifier.estimate(['Leader 100', 'Sol Ring'], 1, { format: 'commander' })[0]?.name).not.toBe(
      'Commander 100',
    );
  });
});
