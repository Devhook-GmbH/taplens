import type { Deck, Match, SideboardGuide } from '@taplens/shared';
import { describe, expect, it } from 'vitest';
import { assignDeck, type DeckManagementDeps, mergeDecks, setDeckFormat } from './deck-management';

/** ADR-0062: deck management basics, on in-memory repositories. */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TS = '2026-12-01T00:00:00.000Z';
const deck = (n: number, over: Partial<Deck> = {}): Deck => ({
  id: id(n),
  name: `Deck ${n}`,
  format: 'pauper',
  mainboard: [{ name: 'Island', count: 60 }],
  sideboard: [],
  createdAt: TS,
  updatedAt: TS,
  ...over,
});
const match = (n: number, over: Partial<Match> = {}): Match => ({
  id: id(100 + n),
  startedAt: TS,
  format: 'pauper',
  games: [],
  ...over,
});
const guide = (n: number, deckId: string, archetype: string): SideboardGuide => ({
  id: id(200 + n),
  deckId,
  opponentArchetypeId: archetype,
  plan: { in: [], out: [] },
  notes: `guide ${n}`,
  updatedAt: TS,
});

const setup = (decks: Deck[], matches: Match[], guides: SideboardGuide[] = []) => {
  const d = new Map(decks.map((x) => [x.id, x]));
  const m = new Map(matches.map((x) => [x.id, x]));
  let g = [...guides];
  const deps: DeckManagementDeps = {
    decks: {
      get: async (k) => d.get(k),
      save: async (x) => {
        d.set(x.id, x);
      },
      remove: async (k) => {
        d.delete(k);
      },
    },
    matches: {
      get: async (k) => m.get(k),
      list: async () => [...m.values()],
      save: async (x) => {
        m.set(x.id, x);
      },
    },
    guides: {
      listForDeck: async (k) => g.filter((x) => x.deckId === k),
      find: async (k, a) => g.find((x) => x.deckId === k && x.opponentArchetypeId === a),
      save: async (x) => {
        g = [...g.filter((y) => y.id !== x.id), x];
        return x;
      },
      removeForDeck: async (k) => {
        g = g.filter((x) => x.deckId !== k);
      },
    },
    now: () => new Date('2026-12-22T21:00:00.000Z'),
  };
  return { deps, decks: d, matches: m, guides: () => g };
};

describe('setDeckFormat', () => {
  it('files the deck under another format; its matches keep theirs', async () => {
    const s = setup([deck(1)], [match(1, { deckId: id(1) })]);
    expect(await setDeckFormat({ id: id(1), format: 'premodern' }, s.deps)).toBe(id(1));
    expect(s.decks.get(id(1))).toMatchObject({ format: 'premodern', updatedAt: '2026-12-22T21:00:00.000Z' });
    expect(s.matches.get(id(101))?.format).toBe('pauper');
  });

  it('does nothing for the same format, an unknown deck or a malformed request', async () => {
    const s = setup([deck(1)], []);
    expect(await setDeckFormat({ id: id(1), format: 'pauper' }, s.deps)).toBeNull();
    expect(await setDeckFormat({ id: id(9), format: 'modern' }, s.deps)).toBeNull();
    for (const bad of [{ id: id(1), format: 'canadian' }, { id: 'x', format: 'modern' }, null])
      expect(await setDeckFormat(bad, s.deps)).toBeNull();
  });
});

describe('mergeDecks', () => {
  it('moves every match and the guides the target lacks, then deletes the merged deck', async () => {
    const revision = id(77);
    const s = setup(
      [deck(1), deck(2)],
      [
        match(1, { deckId: id(1), deckRevisionId: revision, deckLink: 'exact' }),
        match(2, { deckId: id(2) }),
        match(3),
      ],
      [guide(1, id(1), 'pauper-affinity'), guide(2, id(1), 'pauper-burn'), guide(3, id(2), 'pauper-burn')],
    );
    const merged = await mergeDecks({ from: id(1), into: id(2) }, s.deps);
    expect(merged).toEqual({ matches: [id(101)], guides: [id(201), id(202)], removed: id(1) });
    // The merged deck's revision means nothing under the target: its saved list, chosen by the player.
    expect(s.matches.get(id(101))).toEqual(match(1, { deckId: id(2), deckLink: 'user' }));
    expect(s.matches.get(id(103))?.deckId).toBeUndefined();
    expect(s.decks.has(id(1))).toBe(false);
    // The target's own guide wins; the one it lacked moved.
    expect(
      s
        .guides()
        .map((g) => [g.deckId, g.opponentArchetypeId, g.notes])
        .sort(),
    ).toEqual([
      [id(2), 'pauper-affinity', 'guide 1'],
      [id(2), 'pauper-burn', 'guide 3'],
    ]);
  });

  it('refuses the same deck twice, an unknown deck or a malformed request', async () => {
    const s = setup([deck(1)], [match(1, { deckId: id(1) })]);
    expect(await mergeDecks({ from: id(1), into: id(1) }, s.deps)).toBeNull();
    expect(await mergeDecks({ from: id(1), into: id(9) }, s.deps)).toBeNull();
    expect(await mergeDecks({ from: id(1) }, s.deps)).toBeNull();
    expect(s.decks.has(id(1))).toBe(true);
  });
});

describe('assignDeck', () => {
  it('files only the matches without a deck, once each', async () => {
    const s = setup([deck(1), deck(2)], [match(1), match(2, { deckId: id(2) }), match(3)]);
    const assigned = await assignDeck(
      { ids: [id(101), id(102), id(103), id(101), id(199)], deckId: id(1) },
      s.deps,
    );
    expect(assigned).toEqual([id(101), id(103)]);
    expect(s.matches.get(id(101))).toMatchObject({ deckId: id(1), deckLink: 'user' });
    expect(s.matches.get(id(102))?.deckId).toBe(id(2)); // already filed: never moved
  });

  it('does nothing for an unknown deck or a malformed request', async () => {
    const s = setup([deck(1)], [match(1)]);
    expect(await assignDeck({ ids: [id(101)], deckId: id(9) }, s.deps)).toEqual([]);
    expect(await assignDeck({ ids: [], deckId: id(1) }, s.deps)).toEqual([]);
    expect(await assignDeck({ ids: ['x'], deckId: id(1) }, s.deps)).toEqual([]);
    expect(s.matches.get(id(101))?.deckId).toBeUndefined();
  });
});
