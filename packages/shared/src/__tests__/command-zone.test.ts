import { describe, expect, it } from 'vitest';
import { reconcileClientDeck } from '../domain/client-deck.ts';
import {
  commandZoneOmission,
  sameDeckList,
  withCommandZone,
  withoutCommandZoneRevisions,
} from '../domain/command-zone.ts';
import { currentList } from '../domain/deck-lists.ts';
import { syncExternalDecks } from '../domain/deck-sync.ts';
import type { CardEntry } from '../schemas/card.ts';
import type { Deck } from '../schemas/deck.ts';

/*
 * Regression (live Commander match, 2026-12-16): an unchanged Commander deck read as "Rev +0/−1".
 * The client's saved deck counts the commander (100 cards); the list registered for a match holds
 * the library only (99), the commander being in the command zone.
 */

const at = '2026-12-16T12:00:00.000Z';
let n = 0;
const deps = () => ({
  now: () => new Date(at),
  newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
});
const ID = (i: number) => `00000000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`;
const EXTERNAL = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

const COMMANDER = { name: 'Deadpool, Trading Card', count: 1 };
/** 99 library cards: 63 singletons and 36 basic lands. */
const LIBRARY: CardEntry[] = [
  ...Array.from({ length: 63 }, (_, i) => ({ name: `Spell ${i + 1}`, count: 1 })),
  { name: 'Swamp', count: 18 },
  { name: 'Mountain', count: 18 },
];
const FULL = [COMMANDER, ...LIBRARY];
const copies = (list: readonly CardEntry[]) => list.reduce((t, e) => t + e.count, 0);

const synced = (over: Partial<Deck> = {}): Deck => ({
  id: ID(1),
  name: 'Deadpool',
  format: 'commander',
  mainboard: FULL,
  sideboard: [],
  createdAt: at,
  updatedAt: '2026-12-01T00:00:00.000Z',
  origin: 'synced',
  external: { source: 'endstep', id: EXTERNAL },
  ...over,
});

describe('command zone: a list without its commander is the same deck', () => {
  it('fixtures: a 100-card deck, a 99-card library', () => {
    expect(copies(FULL)).toBe(100);
    expect(copies(LIBRARY)).toBe(99);
  });

  it('tells the commander(s) left out, and only them', () => {
    expect(commandZoneOmission(FULL, LIBRARY, ['commander'])).toEqual([COMMANDER]);
    // Partners: two cards in the command zone.
    const partner = { name: 'Partner Two', count: 1 };
    expect(commandZoneOmission([partner, ...FULL], LIBRARY, ['commander'])).toHaveLength(2);
    // A singleton list needs no format label (Duel Commander read as 'other', Oathbreaker…).
    expect(commandZoneOmission(FULL, LIBRARY, ['other'])).toEqual([COMMANDER]);
    // Same lists: nothing left out.
    expect(commandZoneOmission(FULL, FULL, ['commander'])).toBeNull();
  });

  it('is never a real edit: a card added, three cards out, a basic land or a 4-of out', () => {
    const swapped = [...LIBRARY, { name: 'New Spell', count: 1 }];
    expect(commandZoneOmission(FULL, swapped, ['commander'])).toBeNull();
    expect(commandZoneOmission(FULL, LIBRARY.slice(2), ['commander'])).toBeNull();
    const fewerSwamps = FULL.map((e) => (e.name === 'Swamp' ? { ...e, count: 17 } : e));
    expect(commandZoneOmission(FULL, fewerSwamps, ['commander'])).toBeNull();
    // A 60-card constructed deck with a card cut stays a revision.
    const burn = [
      { name: 'Lightning Bolt', count: 4 },
      { name: 'Lava Spike', count: 4 },
      { name: 'Mountain', count: 52 },
    ];
    const cut = [{ name: 'Lightning Bolt', count: 3 }, ...burn.slice(1)];
    expect(commandZoneOmission(burn, cut, ['modern'])).toBeNull();
    expect(sameDeckList(burn, cut, ['modern'])).toBe(false);
    expect(sameDeckList(burn, burn, ['modern'])).toBe(true);
  });
});

describe('reconcileClientDeck: an unmodified Commander deck', () => {
  it('99-card library + commander in the command zone = the saved deck, no revision, nothing saved', () => {
    const saved = synced();
    for (const externalId of [EXTERNAL, undefined]) {
      const r = reconcileClientDeck(
        [saved],
        { format: 'commander', mainboard: LIBRARY, sideboard: [], ...(externalId ? { externalId } : {}) },
        deps(),
      );
      expect(r).toMatchObject({ link: 'exact', badge: { kind: 'synced' }, save: false });
      expect(r.revisionId).toBeUndefined();
      expect(r.deck.revisions ?? []).toEqual([]);
      expect(r.deck.currentRevisionId).toBeUndefined();
    }
  });

  it('an unmodified 60-card deck is the saved deck too', () => {
    const list = [
      { name: 'Lightning Bolt', count: 4 },
      { name: 'Mountain', count: 56 },
    ];
    const r = reconcileClientDeck(
      [synced({ format: 'modern', mainboard: list })],
      { format: 'modern', mainboard: list, sideboard: [], externalId: EXTERNAL },
      deps(),
    );
    expect(r).toMatchObject({ link: 'exact', save: false });
    expect(r.deck.revisions ?? []).toEqual([]);
  });

  it('still records a real edit of a Commander deck', () => {
    const r = reconcileClientDeck(
      [synced()],
      {
        format: 'commander',
        mainboard: [COMMANDER, ...LIBRARY.slice(1), { name: 'New Spell', count: 1 }],
        sideboard: [],
        externalId: EXTERNAL,
      },
      deps(),
    );
    expect(r.badge).toEqual({ kind: 'revision', added: 1, removed: 1 });
  });

  it('drops a phantom "+0/−1" revision recorded before, and saves the deck healed', () => {
    const phantomId = ID(50);
    const saved = synced({
      revisions: [{ id: phantomId, added: [], removed: [COMMANDER], createdAt: at }],
      currentRevisionId: phantomId,
    });
    const r = reconcileClientDeck(
      [saved],
      { format: 'commander', mainboard: LIBRARY, sideboard: [], externalId: EXTERNAL },
      deps(),
    );
    expect(r).toMatchObject({ link: 'exact', badge: { kind: 'synced' }, save: true });
    expect(r.revisionId).toBeUndefined();
    expect(r.deck).not.toHaveProperty('revisions');
    expect(r.deck).not.toHaveProperty('currentRevisionId');
    expect(currentList(r.deck)).toEqual(FULL);
  });

  it('completes a detected deck (commander seen in play) with the command zone', () => {
    const detected = synced({
      id: ID(2),
      origin: 'detected',
      mainboard: [COMMANDER, ...LIBRARY.slice(0, 10)],
    });
    const { external: _, ...unlinked } = detected;
    const r = reconcileClientDeck(
      [unlinked],
      { format: 'commander', mainboard: LIBRARY, sideboard: [] },
      deps(),
    );
    expect(r).toMatchObject({ link: 'exact', save: true, deck: { id: ID(2), origin: 'synced' } });
    expect(copies(r.deck.mainboard)).toBe(100);
  });
});

describe('syncExternalDecks: the client deck with its commander', () => {
  const source = {
    id: EXTERNAL,
    name: 'Deadpool',
    format: 'commander' as const,
    folder: null,
    mainboard: FULL,
    sideboard: [],
  };

  it('completes a deck first saved from a match list (99), without a revision', () => {
    const r = syncExternalDecks([synced({ mainboard: LIBRARY })], [source], deps());
    expect(r).toMatchObject({ revised: 0, updated: 1 });
    expect(r.saves[0]?.revisions ?? []).toEqual([]);
    expect(copies(r.saves[0]?.mainboard ?? [])).toBe(100);
  });

  it('an unmodified deck stays unchanged, either way round', () => {
    expect(syncExternalDecks([synced()], [source], deps())).toMatchObject({ unchanged: 1, saves: [] });
    expect(syncExternalDecks([synced()], [{ ...source, mainboard: LIBRARY }], deps())).toMatchObject({
      unchanged: 1,
      saves: [],
    });
  });

  it('heals a phantom revision on the way', () => {
    const phantomId = ID(51);
    const r = syncExternalDecks(
      [
        synced({
          revisions: [{ id: phantomId, added: [], removed: [COMMANDER], createdAt: at }],
          currentRevisionId: phantomId,
        }),
      ],
      [source],
      deps(),
    );
    expect(r).toMatchObject({ revised: 0, updated: 1 });
    expect(r.saves[0]).not.toHaveProperty('revisions');
    expect(r.saves[0]).not.toHaveProperty('currentRevisionId');
  });

  it('gives the commander back to an edit captured without it (+1/−2 becomes +1/−1)', () => {
    const editId = ID(52);
    const edit = {
      id: editId,
      added: [{ name: 'New Spell', count: 1 }],
      removed: [COMMANDER, { name: 'Spell 1', count: 1 }],
      createdAt: at,
    };
    const deck = synced({ revisions: [edit], currentRevisionId: editId });
    const r = syncExternalDecks(
      [deck],
      [{ ...source, mainboard: [COMMANDER, ...LIBRARY.slice(1), { name: 'New Spell', count: 1 }] }],
      deps(),
    );
    expect(r.revised).toBe(0);
    expect(r.saves[0]?.revisions).toEqual([{ ...edit, removed: [{ name: 'Spell 1', count: 1 }] }]);
    expect(r.saves[0]?.currentRevisionId).toBe(editId);
    expect(copies(r.saves[0]?.mainboard ?? [])).toBe(100);
  });
});

describe('withoutCommandZoneRevisions / withCommandZone', () => {
  it('keeps real revisions and the deck untouched when there is no phantom', () => {
    const real = {
      id: ID(60),
      added: [{ name: 'X', count: 1 }],
      removed: [{ name: 'Spell 2', count: 1 }],
      createdAt: at,
    };
    const deck = synced({ revisions: [real], currentRevisionId: real.id });
    expect(withoutCommandZoneRevisions(deck)).toEqual({ deck, changed: false });
    const phantom = { id: ID(61), added: [], removed: [COMMANDER], createdAt: at };
    const healed = withoutCommandZoneRevisions(
      synced({ revisions: [real, phantom], currentRevisionId: real.id }),
    );
    expect(healed.changed).toBe(true);
    expect(healed.deck.revisions).toEqual([real]);
    expect(healed.deck.currentRevisionId).toBe(real.id);
  });

  it('drops a revision left with no change once its command zone is given back', () => {
    const only = { id: ID(62), added: [], removed: [{ name: 'Partner', count: 2 }], createdAt: at };
    const deck = synced({
      mainboard: [{ name: 'Partner', count: 2 }, ...LIBRARY],
      revisions: [only],
      currentRevisionId: only.id,
    });
    const back = withCommandZone(deck, [{ name: 'Partner', count: 1 }]);
    expect(back.revisions?.[0]?.removed).toEqual([{ name: 'Partner', count: 1 }]);
    const done = withCommandZone(back, [{ name: 'Partner', count: 1 }]);
    expect(done).not.toHaveProperty('revisions');
    expect(done).not.toHaveProperty('currentRevisionId');
  });
});
