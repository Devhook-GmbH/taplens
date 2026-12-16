import { describe, expect, it } from 'vitest';
import { sameDeckIds } from '../domain/deck-identity.ts';
import { currentList, listDiff } from '../domain/deck-lists.ts';
import { type ExternalDeck, MAX_REVISION_ENTRIES, syncExternalDecks } from '../domain/deck-sync.ts';
import { type Deck, DeckSchema, MAX_DECK_REVISIONS } from '../schemas/deck.ts';

const deps = () => {
  let n = 0;
  return {
    now: () => new Date('2026-12-14T10:00:00.000Z'),
    newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  };
};

const prowess: ExternalDeck = {
  id: 'es-deck-1',
  name: 'Izzet Prowess',
  format: 'modern',
  folder: 'Tournament',
  mainboard: [
    { name: 'Lightning Bolt', count: 4 },
    { name: 'Rift Bolt', count: 4 },
    { name: 'Island', count: 4 },
  ],
  sideboard: [{ name: 'Spell Pierce', count: 2 }],
};

const firstSync = () => {
  const d = deps();
  const [deck] = syncExternalDecks([], [prowess], d).saves;
  if (!deck) throw new Error('no deck');
  return { deck, d };
};

describe('listDiff', () => {
  it('returns copies in and out, by card name, sorted', () => {
    expect(
      listDiff(
        [
          { name: 'Rift Bolt', count: 4 },
          { name: 'Island', count: 4 },
        ],
        [
          { name: 'rift bolt', count: 2 },
          { name: 'Play with Fire', count: 2 },
          { name: 'Island', count: 4 },
        ],
      ),
    ).toEqual({ added: [{ name: 'Play with Fire', count: 2 }], removed: [{ name: 'Rift Bolt', count: 2 }] });
  });
});

describe('syncExternalDecks', () => {
  it('creates a synced deck the first time, with folder, format and a link to the client deck', () => {
    const result = syncExternalDecks([], [prowess], deps());
    expect(result).toMatchObject({ created: 1, revised: 0, updated: 0, unchanged: 0 });
    const [deck] = result.saves;
    expect(DeckSchema.parse(deck)).toEqual({
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Izzet Prowess',
      format: 'modern',
      folder: 'Tournament',
      origin: 'synced',
      external: { source: 'endstep', id: 'es-deck-1' },
      mainboard: prowess.mainboard,
      sideboard: prowess.sideboard,
      createdAt: '2026-12-14T10:00:00.000Z',
      updatedAt: '2026-12-14T10:00:00.000Z',
    });
  });

  it('saves nothing when the client deck did not change', () => {
    const { deck, d } = firstSync();
    expect(syncExternalDecks([deck], [prowess], d)).toMatchObject({ saves: [], unchanged: 1 });
  });

  it('records a +X / −Y revision against the saved list and makes it current', () => {
    const { deck, d } = firstSync();
    const changed = {
      ...prowess,
      mainboard: [
        { name: 'Lightning Bolt', count: 4 },
        { name: 'Rift Bolt', count: 2 },
        { name: 'Play with Fire', count: 2 },
        { name: 'Island', count: 4 },
      ],
    };
    const result = syncExternalDecks([deck], [changed], d);
    expect(result).toMatchObject({ revised: 1, created: 0 });
    const [next] = result.saves;
    expect(next?.mainboard).toEqual(deck.mainboard);
    expect(next?.revisions).toEqual([
      {
        id: '00000000-0000-4000-8000-000000000002',
        added: [{ name: 'Play with Fire', count: 2 }],
        removed: [{ name: 'Rift Bolt', count: 2 }],
        createdAt: '2026-12-14T10:00:00.000Z',
      },
    ]);
    expect(next?.currentRevisionId).toBe('00000000-0000-4000-8000-000000000002');
    if (!next) throw new Error('no deck');
    expect(DeckSchema.safeParse(next).success).toBe(true);
    expect(currentList(next)).toEqual(
      expect.arrayContaining([
        { name: 'Rift Bolt', count: 2 },
        { name: 'Play with Fire', count: 2 },
      ]),
    );

    // A second change is again a diff against the saved list; going back reuses what exists.
    const again = syncExternalDecks([next], [{ ...prowess, mainboard: prowess.mainboard }], d);
    expect(again.saves[0]?.currentRevisionId).toBeUndefined();
    expect(again.saves[0]?.revisions).toHaveLength(1);
    const back = syncExternalDecks(again.saves, [changed], d);
    expect(back.saves[0]?.revisions).toHaveLength(1);
    expect(back.saves[0]?.currentRevisionId).toBe('00000000-0000-4000-8000-000000000002');
  });

  it('follows name, format, folder and sideboard changes without a revision', () => {
    const { deck, d } = firstSync();
    const result = syncExternalDecks(
      [deck],
      [{ ...prowess, name: 'Prowess v2', folder: null, sideboard: [{ name: 'Mystical Dispute', count: 3 }] }],
      d,
    );
    expect(result).toMatchObject({ updated: 1, revised: 0 });
    expect(result.saves[0]).toMatchObject({
      name: 'Prowess v2',
      sideboard: [{ name: 'Mystical Dispute', count: 3 }],
    });
    expect(result.saves[0]).not.toHaveProperty('folder');
    expect(result.saves[0]?.revisions).toBeUndefined();
  });

  it('continues in a new deck when the change is too large for a revision, keeping the old history and link', () => {
    const { deck, d } = firstSync();
    const rebuilt = {
      ...prowess,
      mainboard: Array.from({ length: MAX_REVISION_ENTRIES + 1 }, (_, i) => ({
        name: `Card ${i}`,
        count: 1,
      })),
    };
    const result = syncExternalDecks([deck], [rebuilt], d);
    expect(result).toMatchObject({ created: 1, revised: 0 });
    const [old, fresh] = result.saves;
    expect(old?.id).toBe(deck.id);
    // Same client deck (ADR-0030): the old one keeps the link, superseded by the new one.
    expect(old?.external).toEqual({ source: 'endstep', id: 'es-deck-1' });
    expect(old?.supersededBy).toBe(fresh?.id);
    expect(old?.mainboard).toEqual(deck.mainboard);
    expect(fresh?.external).toEqual({ source: 'endstep', id: 'es-deck-1' });
    expect(fresh?.supersededBy).toBeUndefined();
    expect(fresh?.mainboard).toEqual(rebuilt.mainboard);
    expect(sameDeckIds(result.saves, deck.id)).toEqual(new Set([deck.id, fresh?.id]));

    // The next sync follows the successor only, even when the superseded deck was updated later.
    const later = { ...(old as Deck), updatedAt: '2030-01-01T00:00:00.000Z' };
    const next = syncExternalDecks([later, fresh as Deck], [{ ...rebuilt, name: 'Prowess v3' }], d);
    expect(next.saves.map((s) => [s.id, s.name])).toEqual([[fresh?.id, 'Prowess v3']]);
  });

  it('starts a new deck when no revision slot is left', () => {
    const { deck, d } = firstSync();
    const full: Deck = {
      ...deck,
      revisions: Array.from({ length: MAX_DECK_REVISIONS }, (_, i) => ({
        id: `10000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
        added: [{ name: `Card ${i}`, count: 1 }],
        removed: [],
        createdAt: '2026-12-13T10:00:00.000Z',
      })),
    };
    const result = syncExternalDecks([full], [{ ...prowess, mainboard: [{ name: 'Opt', count: 4 }] }], d);
    expect(result.created).toBe(1);
    const [old, fresh] = result.saves;
    expect(old?.supersededBy).toBe(fresh?.id);
    expect(result.saves.map((s) => s.external)).toEqual([
      { source: 'endstep', id: 'es-deck-1' },
      { source: 'endstep', id: 'es-deck-1' },
    ]);
  });

  it('links to the most recent deck for a client id, ignores duplicates and never deletes', () => {
    const { deck, d } = firstSync();
    const older = {
      ...deck,
      id: '00000000-0000-4000-8000-0000000000aa',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    const imported: Deck = { ...deck, id: '00000000-0000-4000-8000-0000000000bb', origin: 'imported' };
    delete imported.external;
    const result = syncExternalDecks([older, deck, imported], [{ ...prowess, name: 'Renamed' }, prowess], d);
    expect(result.saves.map((s) => s.id)).toEqual([deck.id]);
    expect(syncExternalDecks([deck], [], d).saves).toEqual([]);
  });
});
