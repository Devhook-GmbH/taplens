import { describe, expect, it } from 'vitest';
import { BRIDGE_SOURCE, BRIDGE_VERSION, BridgeEnvelopeSchema } from '../endstep/bridge.ts';
import { BridgeExternalDeckSchema } from '../endstep/deck-library.ts';
import {
  DECK_LIBRARY_LIMITS,
  projectDeckIndex,
  projectDeckLibrary,
  projectFolders,
} from '../endstep/deck-library-projection.ts';

const SECRETS = [
  'eyJhbGciOiJIUzI1NiJ9.secret-access',
  'secret-auth-token',
  'eyJ.jwt.value',
  'owner@example.com',
  'user-4242',
  'https://endstep.cc/share/abc123',
  'session-xyz',
  '2026-12-15T10:00:00Z',
  'refresh-me',
];

/** Every output must pass the schema the bridge and the background re-validate with. */
const project = (raw: unknown) => {
  const decks = projectDeckLibrary(raw);
  for (const deck of decks) expect(BridgeExternalDeckSchema.safeParse(deck).success).toBe(true);
  if (decks.length > 0)
    expect(
      BridgeEnvelopeSchema.safeParse({
        source: BRIDGE_SOURCE,
        version: BRIDGE_VERSION,
        kind: 'deck-library',
        decks,
      }).success,
    ).toBe(true);
  return decks;
};

const burn = {
  id: 'd1',
  name: 'Burn',
  format: 'Modern',
  mainboard: [
    { name: 'Lightning Bolt', count: 4 },
    { name: 'Mountain', count: 20 },
  ],
  sideboard: [{ name: 'Smash to Smithereens', count: 3 }],
};

describe('projectDeckLibrary: shapes', () => {
  it('reads a top-level array of decks', () => {
    expect(project([burn])).toEqual([
      {
        id: 'd1',
        name: 'Burn',
        format: 'modern',
        folder: null,
        mainboard: [
          { name: 'Lightning Bolt', count: 4 },
          { name: 'Mountain', count: 20 },
        ],
        sideboard: [{ name: 'Smash to Smithereens', count: 3 }],
      },
    ]);
  });

  it('reads { decks | data | items | results } wrappers, one level of nesting included', () => {
    for (const key of ['decks', 'data', 'items', 'results'])
      expect(project({ [key]: [burn] }), key).toHaveLength(1);
    expect(project({ data: { decks: [burn] } })).toHaveLength(1);
    expect(project({ data: { data: { decks: [burn] } } })).toEqual([]); // never deeper
  });

  it('reads aliases: title, deckId/uuid (numbers too), formatName/legality, folder/tag/tags/category', () => {
    const [a, b, c, d] = project([
      {
        deckId: 7,
        title: 'Mono-Red',
        formatName: 'STANDARD',
        folderName: 'Arena',
        main: [{ cardName: 'Shock', qty: 4 }],
      },
      {
        uuid: 'u-1',
        name: 'Elves',
        legality: { name: 'pauper' },
        tags: ['Budget', 'x'],
        cards: [{ name: 'Llanowar Elves', quantity: 4 }],
      },
      {
        id: 'c',
        name: 'Ur-Dragon',
        format: 'Duel Commander', // our `commander` (multiplayer EDH is 'other', ADR-0061)
        tag: { name: 'Casual' },
        maindeck: [{ card: { name: 'The Ur-Dragon' }, amount: 1 }],
      },
      {
        id: 'd',
        name: 'Storm',
        format: 'legacy',
        category: 'Combo',
        mainBoard: { 'Dark Ritual': 4, Tendrils: 1 },
      },
    ]);
    expect(a).toMatchObject({ id: '7', name: 'Mono-Red', format: 'standard', folder: 'Arena' });
    expect(a?.mainboard).toEqual([{ name: 'Shock', count: 4 }]);
    expect(b).toMatchObject({ id: 'u-1', format: 'pauper', folder: 'Budget' });
    expect(c).toMatchObject({ format: 'commander', folder: 'Casual' });
    expect(c?.mainboard).toEqual([{ name: 'The Ur-Dragon', count: 1 }]);
    expect(d?.mainboard).toEqual([
      { name: 'Dark Ritual', count: 4 },
      { name: 'Tendrils', count: 1 },
    ]);
  });

  it('splits one card list by board/zone/section; drops maybeboard and other boards', () => {
    const [deck] = project([
      {
        id: 'x',
        name: 'Mixed',
        format: 'pioneer',
        cards: [
          { name: 'Fatal Push', count: 4, board: 'main' },
          { name: 'Duress', count: 2, zone: 'Sideboard' },
          { name: 'Go Blank', count: 1, section: 'side' },
          { name: 'Ugin', count: 1, board: 'maybeboard' },
          { name: 'Thing', count: 1, board: 42 },
          { name: 'Commander Card', count: 1, board: 'commander' },
        ],
        sideBoard: [{ name: 'Duress', count: 1 }],
      },
    ]);
    expect(deck?.mainboard).toEqual([
      { name: 'Fatal Push', count: 4 },
      { name: 'Commander Card', count: 1 },
    ]);
    expect(deck?.sideboard).toEqual([
      { name: 'Duress', count: 3 },
      { name: 'Go Blank', count: 1 },
    ]);
  });

  it('reads a folder tree; a deck’s own folder wins over the folder it sits in', () => {
    const decks = project({
      folders: [
        { name: 'Modern', decks: [burn, { ...burn, id: 'd2', folder: 'Testing' }] },
        { name: { bad: true }, decks: [{ ...burn, id: 'd3' }] },
      ],
    });
    expect(decks.map((d) => [d.id, d.folder])).toEqual([
      ['d1', 'Modern'],
      ['d2', 'Testing'],
      ['d3', null],
    ]);
  });
});

describe('projectDeckLibrary: bounds and garbage', () => {
  it('skips decks without id, title or mainboard', () => {
    expect(
      project([
        { ...burn, id: undefined },
        { ...burn, id: '' },
        { ...burn, id: Number.NaN },
        { ...burn, id: 'x'.repeat(DECK_LIBRARY_LIMITS.id + 1) },
        { ...burn, name: '   ' },
        { ...burn, mainboard: [] },
        { ...burn, mainboard: [{ name: 'X', count: 0 }] },
        'not a deck',
        null,
      ]),
    ).toEqual([]);
  });

  it('keeps a deck of a format we do not name (casual, Canadian Highlander…) as other', () => {
    const decks = project([
      { ...burn, id: 'a', format: 'constructed', formatId: 'canadian-highlander' },
      { ...burn, id: 'b', format: undefined },
      { ...burn, id: 'c', format: 'Oathbreaker' },
    ]);
    expect(decks.map((d) => [d.id, d.format])).toEqual([
      ['a', 'other'],
      ['b', 'other'],
      ['c', 'other'],
    ]);
  });

  it("counts a singleton deck's commanders in its main deck (game client: `commanders` beside `cards`)", () => {
    const [deck] = project([
      {
        id: 'dc',
        name: 'Atraxa',
        formatId: 'duel-commander',
        commanders: [{ name: 'Atraxa, Grand Unifier', quantity: 1 }],
        cards: [{ name: 'Sol Ring', quantity: 1 }],
      },
      { id: 'one', name: 'Solo', formatId: 'duel-commander', commanders: 'Kenrith', cards: ['Island'] },
    ]);
    expect(deck).toMatchObject({
      format: 'commander',
      mainboard: [
        { name: 'Atraxa, Grand Unifier', count: 1 },
        { name: 'Sol Ring', count: 1 },
      ],
    });
  });

  it('merges duplicate names case-insensitively and caps counts, entries, titles and folders', () => {
    const [deck] = project([
      {
        id: 'big',
        name: `  ${'T'.repeat(200)}  `,
        format: 'vintage',
        folder: 'F'.repeat(200),
        mainboard: [
          { name: 'Island', count: 200 },
          { name: 'island', count: 200 },
          ...Array.from({ length: 300 }, (_, i) => ({ name: `Card ${i}`, count: 1 })),
        ],
        sideboard: Array.from({ length: 40 }, (_, i) => ({ name: `Side ${i}`, count: 1 })),
      },
    ]);
    expect(deck?.name).toHaveLength(DECK_LIBRARY_LIMITS.name);
    expect(deck?.folder).toHaveLength(DECK_LIBRARY_LIMITS.folder);
    expect(deck?.mainboard[0]).toEqual({ name: 'Island', count: DECK_LIBRARY_LIMITS.count });
    expect(deck?.mainboard).toHaveLength(DECK_LIBRARY_LIMITS.mainEntries);
    expect(deck?.sideboard).toHaveLength(DECK_LIBRARY_LIMITS.sideEntries);
  });

  it('skips entries with an invalid count or name; an absent count means one copy', () => {
    const [deck] = project([
      {
        ...burn,
        mainboard: [
          { name: 'Sol Ring' },
          { name: 'A', count: 1.5 },
          { name: 'B', count: '4' },
          { name: 'C', count: 251 },
          { name: 'x'.repeat(DECK_LIBRARY_LIMITS.card + 1), count: 1 },
          { count: 4 },
        ],
        sideboard: { Negate: '2', Duress: 2 },
      },
    ]);
    expect(deck?.mainboard).toEqual([{ name: 'Sol Ring', count: 1 }]);
    expect(deck?.sideboard).toEqual([{ name: 'Duress', count: 2 }]);
  });

  it('keeps the first deck of a repeated id and stops at the deck limit', () => {
    expect(project([burn, { ...burn, name: 'Other' }]).map((d) => d.name)).toEqual(['Burn']);
    const many = Array.from({ length: DECK_LIBRARY_LIMITS.decks + 50 }, (_, i) => ({ ...burn, id: `d${i}` }));
    expect(project(many)).toHaveLength(DECK_LIBRARY_LIMITS.decks);
  });

  it('never throws, whatever it is given', () => {
    const hostile = new Proxy(
      {},
      {
        get() {
          throw new Error('boom');
        },
      },
    );
    for (const raw of [undefined, null, 42, 'decks', [], {}, { decks: 'x' }, hostile, [hostile]])
      expect(() => projectDeckLibrary(raw)).not.toThrow();
  });
});

describe('projectDeckLibrary: privacy (allow-list only)', () => {
  it('drops tokens, owners, e-mails, user ids, sharing links and timestamps wherever they sit', () => {
    const payload = {
      accessToken: SECRETS[0],
      authToken: SECRETS[1],
      jwt: SECRETS[2],
      session: SECRETS[6],
      refreshToken: SECRETS[8],
      user: { id: SECRETS[4], email: SECRETS[3] },
      decks: [
        {
          ...burn,
          owner: { email: SECRETS[3], id: SECRETS[4] },
          userId: SECRETS[4],
          shareUrl: SECRETS[5],
          url: SECRETS[5],
          createdAt: SECRETS[7],
          updatedAt: SECRETS[7],
          authToken: SECRETS[1],
          folder: { name: 'Modern', ownerId: SECRETS[4], token: SECRETS[1] },
          mainboard: [
            {
              name: 'Lightning Bolt',
              count: 4,
              addedBy: SECRETS[3],
              card: { name: 'Lightning Bolt', jwt: SECRETS[2] },
            },
          ],
          sideboard: [{ name: 'Smash to Smithereens', count: 3, url: SECRETS[5] }],
        },
      ],
    };
    const decks = project(payload);
    expect(decks).toHaveLength(1);
    const json = JSON.stringify(decks);
    for (const secret of SECRETS) expect(json, secret).not.toContain(secret);
    expect(Object.keys(decks[0] ?? {}).sort()).toEqual([
      'folder',
      'format',
      'id',
      'mainboard',
      'name',
      'sideboard',
    ]);
    for (const entry of [...(decks[0]?.mainboard ?? []), ...(decks[0]?.sideboard ?? [])])
      expect(Object.keys(entry).sort()).toEqual(['count', 'name']);
  });

  it('builds new objects: mutating the input afterwards never changes the output', () => {
    const card = { name: 'Lightning Bolt', count: 4 };
    const input = { ...burn, mainboard: [card] };
    const [deck] = project([input]);
    card.count = 99;
    input.name = 'changed';
    expect(deck?.name).toBe('Burn');
    expect(deck?.mainboard[0]?.count).toBe(4);
  });
});

describe('projectDeckIndex / projectFolders (ADR-0026)', () => {
  const A = '00000000-0000-4000-8000-0000000000a1';
  it('lists decks without cards, folder paths from the folder list, UUID ids only', () => {
    const folders = projectFolders([
      { id: 'root', name: 'Paper', parentId: null },
      { id: 'sub', name: '  Premodern ', parentId: 'root' },
      { id: 'loop-a', name: 'A', parentId: 'loop-b' },
      { id: 'loop-b', name: 'B', parentId: 'loop-a' },
      { id: 'nameless', parentId: null },
      'junk',
    ]);
    expect(folders.get('sub')).toBe('Paper / Premodern');
    expect(folders.get('loop-a')?.split(' / ').length).toBeLessThanOrEqual(8); // a cycle ends
    expect(folders.has('nameless')).toBe(false);
    expect(
      projectDeckIndex(
        [
          { id: A, name: 'Goblins', formatId: 'Premodern', cardCount: 75, folderId: 'sub', cards: ['x'] },
          { id: A, name: 'Duplicate' },
          { id: '00000000-0000-4000-8000-0000000000b2', title: 'Old', cardCount: -3, folder: 'Box' },
          { id: 'x/../y', name: 'Path' },
          { id: '00000000-0000-4000-8000-0000000000c3' },
        ],
        folders,
      ),
    ).toEqual([
      { id: A, name: 'Goblins', format: 'premodern', folder: 'Paper / Premodern', cardCount: 75 },
      {
        id: '00000000-0000-4000-8000-0000000000b2',
        name: 'Old',
        format: 'other',
        folder: 'Box',
        cardCount: null,
      },
    ]);
  });

  it('never throws on garbage', () => {
    expect(projectFolders({ folders: 'x' }).size).toBe(0);
    expect(projectFolders({ folders: [{ id: 'f', name: 'F' }] }).get('f')).toBe('F');
    expect(projectFolders(null).size).toBe(0);
    expect(projectDeckIndex(null)).toEqual([]);
    const hostile = new Proxy([], {
      get() {
        throw new Error('trap');
      },
    });
    expect(projectDeckIndex(hostile)).toEqual([]);
    expect(projectFolders(hostile).size).toBe(0);
  });
});
