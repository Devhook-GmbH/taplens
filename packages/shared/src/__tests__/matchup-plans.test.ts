import { describe, expect, it, vi } from 'vitest';
import {
  deckMatchups,
  type MatchupScope,
  matchupPlan,
  pickedEntries,
  pickedTotal,
  pickerFor,
  stepPick,
} from '../domain/matchup-plans.ts';
import type { Format } from '../schemas/card.ts';
import type { SideboardGuide } from '../schemas/guide.ts';
import type { Match, SideboardPlan } from '../schemas/match.ts';

const ID = (i: number) => `00000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`;
const DECK = ID(1);
const COPY = ID(2); // the same deck, an older copy
const OTHER_DECK = ID(3);
const FORMATS: Readonly<Record<string, Format>> = {
  'pauper-burn': 'pauper',
  'pauper-affinity': 'pauper',
  'standard-izzet-prowess': 'standard',
};
const PYRO: SideboardPlan = { in: [{ name: 'Pyroblast', count: 2 }], out: [{ name: 'Lava Dart', count: 2 }] };

const match = (i: number, over: Partial<Match> & { plan?: SideboardPlan } = {}): Match => {
  const { plan, ...rest } = over;
  return {
    id: ID(40 + i),
    startedAt: `2026-12-${String(i).padStart(2, '0')}T10:00:00.000Z`,
    format: 'pauper',
    deckId: DECK,
    games: [
      { number: 1, onThePlay: true, opponentCardsSeen: [] },
      { number: 2, onThePlay: false, opponentCardsSeen: [], ...(plan ? { sideboardPlan: plan } : {}) },
    ],
    ...rest,
  };
};
const guide = (archetype: string, over: Partial<SideboardGuide> = {}): SideboardGuide => ({
  id: ID(80 + Object.keys(FORMATS).indexOf(archetype) + 1),
  deckId: DECK,
  opponentArchetypeId: archetype,
  plan: { in: [{ name: 'Hydroblast', count: 1 }], out: [{ name: 'Fireblast', count: 1 }] },
  notes: '',
  updatedAt: '2026-12-10T00:00:00.000Z',
  ...over,
});
const scope = (over: Partial<MatchupScope> = {}): MatchupScope => ({
  deckIds: new Set([DECK, COPY]),
  deckIdOrder: [DECK, COPY],
  format: 'pauper',
  archetypeOf: (m) => m.opponentArchetypeId,
  formatOf: (id) => FORMATS[id],
  ...over,
});

describe('deckMatchups (the Sideboard view of one deck, ADR-0036)', () => {
  it('surfaces the latest recorded swaps of each matchup faced, without a saved guide', () => {
    const result = deckMatchups(
      [
        match(1, { opponentArchetypeId: 'pauper-burn', plan: PYRO }),
        match(2, { opponentArchetypeId: 'pauper-affinity' }), // no sideboarding
        match(3, { opponentArchetypeId: 'pauper-burn', deckId: COPY, plan: PYRO }),
      ],
      [],
      scope(),
    );
    expect(result.faced).toEqual(['pauper-burn', 'pauper-affinity']); // most recent first
    expect(result.plans).toEqual([
      {
        archetypeId: 'pauper-burn',
        guide: null,
        learned: {
          matches: 2,
          in: [{ name: 'Pyroblast', count: 2, matches: 2 }],
          out: [{ name: 'Lava Dart', count: 2, matches: 2 }],
        },
      },
    ]);
  });

  it('never lists a guide or a match of another format, other decks, or the "Other" archetype', () => {
    const result = deckMatchups(
      [
        match(1, { opponentArchetypeId: 'standard-izzet-prowess', format: 'standard', plan: PYRO }),
        match(2, { opponentArchetypeId: 'pauper-burn', deckId: OTHER_DECK, plan: PYRO }),
        match(3, { opponentArchetypeId: 'other', plan: PYRO }),
        match(4, { plan: PYRO }), // archetype unknown
      ],
      [
        guide('standard-izzet-prowess'),
        guide('pauper-affinity', { deckId: OTHER_DECK }),
        guide('pauper-burn'),
      ],
      scope(),
    );
    expect(result.faced).toEqual([]);
    expect(result.plans.map((p) => p.archetypeId)).toEqual(['pauper-burn']);
  });

  it('keeps a guide for an archetype the catalogue no longer knows (its format cannot be told)', () => {
    const result = deckMatchups([], [guide('pauper-retired' as never, { id: ID(90) })], scope());
    expect(result.plans.map((p) => p.archetypeId)).toEqual(['pauper-retired']);
  });

  it('prefers the deck’s own guide, then the newest of the same deck, and pairs it with the swaps', () => {
    const own = guide('pauper-burn', { id: ID(91), notes: 'own' });
    const copyNew = guide('pauper-burn', { id: ID(92), deckId: COPY, updatedAt: '2026-12-12T00:00:00.000Z' });
    const copyOld = guide('pauper-affinity', { id: ID(93), deckId: COPY, notes: 'old' });
    const copyNewer = guide('pauper-affinity', {
      id: ID(94),
      deckId: COPY,
      notes: 'newer',
      updatedAt: '2026-12-14T00:00:00.000Z',
    });
    const result = deckMatchups(
      [match(1, { opponentArchetypeId: 'pauper-burn', plan: PYRO })],
      [copyNew, own, copyOld, copyNewer],
      scope(),
    );
    const burn = result.plans.find((p) => p.archetypeId === 'pauper-burn');
    expect(burn?.guide?.notes).toBe('own');
    expect(burn?.learned?.matches).toBe(1);
    expect(result.plans.find((p) => p.archetypeId === 'pauper-affinity')?.guide?.notes).toBe('newer');
  });

  it('classifies each past match once however many matchups it is tried for', () => {
    const archetypeOf = vi.fn((m: Match) => (m.id === ID(41) ? 'pauper-burn' : 'pauper-affinity'));
    deckMatchups([match(1, { plan: PYRO }), match(2, { plan: PYRO })], [], scope({ archetypeOf }));
    expect(archetypeOf).toHaveBeenCalledTimes(2);
  });

  it('for a deck of an unknown format: guides unfiltered, nothing learnt', () => {
    const result = deckMatchups(
      [match(1, { format: 'other', opponentArchetypeId: 'pauper-burn', plan: PYRO })],
      [guide('standard-izzet-prowess')],
      scope({ format: 'other' }),
    );
    expect(result).toEqual({ faced: [], plans: [expect.objectContaining({ learned: null })] });
  });
});

describe('the card picker', () => {
  const side = [
    { name: 'Pyroblast', count: 4 },
    { name: 'Fire // Ice', count: 2 },
  ];

  it('lists the pool with the plan on it (by any face, capped), then cards no longer in the pool', () => {
    const rows = pickerFor(side, [
      { name: 'Fire', count: 1 },
      { name: 'Pyroblast', count: 9 },
      { name: 'Hydroblast', count: 2 },
    ]);
    expect(rows).toEqual([
      { name: 'Pyroblast', available: 4, count: 4, missing: false },
      { name: 'Fire // Ice', available: 2, count: 1, missing: false },
      { name: 'Hydroblast', available: 2, count: 2, missing: true },
    ]);
    expect(pickedEntries(rows)).toEqual([
      { name: 'Pyroblast', count: 4 },
      { name: 'Fire // Ice', count: 1 },
      { name: 'Hydroblast', count: 2 },
    ]);
    expect(pickedTotal(rows)).toBe(7);
  });

  it('steps one copy at a time within none … the copies available', () => {
    let rows = pickerFor(side, []);
    rows = stepPick(rows, 'Fire // Ice', 1);
    rows = stepPick(rows, 'Fire // Ice', 1);
    rows = stepPick(rows, 'Fire // Ice', 1); // only 2 in the sideboard
    rows = stepPick(rows, 'Pyroblast', -1); // never below none
    expect(pickedEntries(rows)).toEqual([{ name: 'Fire // Ice', count: 2 }]);
    expect(pickedEntries(stepPick(rows, 'Fire // Ice', -1))).toEqual([{ name: 'Fire // Ice', count: 1 }]);
  });

  it('shows the saved guide over the recorded swaps, and the swaps without one', () => {
    const learned = {
      matches: 3,
      in: [{ name: 'Pyroblast', count: 2, matches: 3 }],
      out: [{ name: 'Lava Dart', count: 2, matches: 3 }],
    };
    expect(matchupPlan({ archetypeId: 'pauper-burn', guide: null, learned })).toEqual(PYRO);
    expect(matchupPlan({ archetypeId: 'pauper-burn', guide: guide('pauper-burn'), learned })).toEqual(
      guide('pauper-burn').plan,
    );
    expect(matchupPlan({ archetypeId: 'pauper-burn', guide: null, learned: null })).toBeNull();
  });
});
