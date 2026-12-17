import { describe, expect, it } from 'vitest';
import { CatalogueArchetypeSchema, MetagameCatalogueSchema } from '../metagame/catalogue.ts';
import { MetagameClassifier } from '../metagame/classifier.ts';
import {
  type LiveArchetypeRef,
  liveArchetypes,
  liveCommanders,
  toCatalogueArchetypes,
} from '../metagame/endstep-metagame.ts';

/*
 * ADR-0046 regression: in Duel Commander the client's card list of an archetype is its 99 — the
 * commander is in the command zone, never listed. Its most played cards are fetchlands and staples
 * every deck shares, so the opponent's commander alone (Tasigur, already in "Cards seen") matched no
 * signature and the overlay estimated nothing. The deck list names the commander(s) in `keyCards`.
 */

/** The 99's most played cards as the client lists them (2026-12-17): shared lands and staples. */
const STAPLES = ['Command Tower', 'Misty Rainforest', 'Polluted Delta', 'Verdant Catacombs', 'Brainstorm'];
const live = (
  slug: string,
  name: string,
  share: number,
  keyCards: string[],
  extra: string[] = [],
): LiveArchetypeRef & { signature: Array<{ name: string; weight: number }> } => ({
  slug,
  name,
  share,
  keyCards,
  signature: [...STAPLES, ...extra].map((card, i) => ({ name: card, weight: 1 - i / 100 })),
});

const DUEL_COMMANDER = [
  live(
    'rakdos-deadpool-13da',
    'Rakdos Deadpool, Trading Card',
    0.058,
    ['Deadpool, Trading Card'],
    ['Fable of the Mirror-Breaker'],
  ),
  live('jeskai-kraum-yoshimaru-1e5e', 'Jeskai Kraum / Yoshimaru', 0.015, [
    "Kraum, Ludevic's Opus",
    'Yoshimaru, Ever Faithful',
  ]),
  live('esper-silas-renn-yoshimaru-a34e', 'Esper Silas Renn / Yoshimaru', 0.006, [
    'Silas Renn, Seeker Adept',
    'Yoshimaru, Ever Faithful',
  ]),
  live(
    'sultai-tasigur-c903',
    'Sultai Tasigur, the Golden Fang',
    0.011,
    ['Tasigur, the Golden Fang'],
    ['Thoughtseize'],
  ),
  live(
    'mono-black-sheoldred-48c3',
    'Mono-Black Sheoldred, the Apocalypse',
    0.005,
    ['Sheoldred, the Apocalypse'],
    ['Thoughtseize'],
  ),
];

const classifierOf = (archetypes: ReturnType<typeof toCatalogueArchetypes>) =>
  new MetagameClassifier(
    MetagameCatalogueSchema.parse({
      schemaVersion: 1,
      version: '2026-12-17',
      source: 'test',
      formats: { commander: archetypes },
      legality: {},
    }),
  );

describe('commanders from the client metagame (ADR-0046)', () => {
  it('reads keyCards from the deck list; odd entries are dropped, not the deck', () => {
    const refs = liveArchetypes({
      decks: {
        items: [
          {
            slug: 'a-1',
            name: 'Jeskai Kraum / Yoshimaru',
            share: { rate: 0.02 },
            keyCards: ["Kraum, Ludevic's Opus", 'Yoshimaru, Ever Faithful'],
          },
          {
            slug: 'b-2',
            name: 'Sultai Tasigur',
            share: { rate: 0.01 },
            keyCards: [' Tasigur, the Golden Fang ', 7, '', null],
          },
          { slug: 'c-3', name: 'No key cards', share: { rate: 0.005 } },
          { slug: 'd-4', name: 'Odd key cards', share: { rate: 0.004 }, keyCards: 'Tasigur' },
        ],
      },
    });
    expect(refs.map((r) => [r.name, r.keyCards])).toEqual([
      ['Jeskai Kraum / Yoshimaru', ["Kraum, Ludevic's Opus", 'Yoshimaru, Ever Faithful']],
      ['Sultai Tasigur', ['Tasigur, the Golden Fang']],
      ['No key cards', []],
    ]); // the last one fails its item schema: skipped on its own
  });

  it('only a Commander format names a deck by one or two key cards, never basics', () => {
    expect(liveCommanders('commander', { keyCards: ['Tasigur, the Golden Fang'] })).toEqual([
      'Tasigur, the Golden Fang',
    ]);
    expect(liveCommanders('brawl', { keyCards: ['A', 'B'] })).toEqual(['A', 'B']);
    expect(liveCommanders('pauper', { keyCards: ['Extract a Confession'] })).toEqual([]);
    expect(liveCommanders('commander', { keyCards: ['A', 'B', 'C'] })).toEqual([]);
    expect(liveCommanders('commander', { keyCards: ['Island'] })).toEqual([]);
    expect(liveCommanders('commander', {})).toEqual([]);
  });

  it('puts the commander(s) first in the signature, at full weight, and keeps them', () => {
    const [deadpool, kraum] = toCatalogueArchetypes('commander', DUEL_COMMANDER);
    expect(deadpool?.commanders).toEqual(['Deadpool, Trading Card']);
    expect(deadpool?.signature[0]).toEqual({ name: 'Deadpool, Trading Card', weight: 1 });
    expect(kraum?.commanders).toEqual(["Kraum, Ludevic's Opus", 'Yoshimaru, Ever Faithful']);
    expect(kraum?.signature.slice(0, 2).map((c) => c.name)).toEqual(kraum?.commanders);
    // A constructed format keeps its list as the client gives it.
    const [pauper] = toCatalogueArchetypes('pauper', [
      { ...live('dimir-1', 'Dimir Control', 0.09, ['Extract a Confession']) },
    ]);
    expect(pauper?.commanders).toBeUndefined();
    expect(pauper?.signature.map((c) => c.name)).toEqual(STAPLES);
  });

  it('accepts one or two commanders in the catalogue schema, nothing else', () => {
    const base = { id: 'commander-x', name: 'X', signature: [{ name: 'X', weight: 1 }] };
    expect(CatalogueArchetypeSchema.safeParse({ ...base, commanders: ['X'] }).success).toBe(true);
    expect(CatalogueArchetypeSchema.safeParse({ ...base, commanders: [] }).success).toBe(false);
    expect(CatalogueArchetypeSchema.safeParse({ ...base, commanders: ['A', 'B', 'C'] }).success).toBe(false);
  });
});

describe('estimating a Commander opponent (ADR-0046)', () => {
  const classifier = classifierOf(toCatalogueArchetypes('commander', DUEL_COMMANDER));
  const top = (cards: string[], commanders?: string[]) =>
    classifier.estimate(cards, 3, { format: 'commander', ...(commanders ? { commanders } : {}) })[0];

  it('regression: the commander alone in "Cards seen" names the deck', () => {
    const [estimate] = classifier.estimate(['Tasigur, the Golden Fang'], 3, { format: 'commander' });
    expect(estimate?.name).toBe('Sultai Tasigur, the Golden Fang');
    expect(estimate?.confidence).toBeGreaterThan(0.5); // enough for the sideboard plan
  });

  it('without the commander, the old (live) signatures alone said nothing: staples only', () => {
    const old = classifierOf(
      toCatalogueArchetypes(
        'commander',
        DUEL_COMMANDER.map(({ keyCards: _, ...rest }) => rest),
      ),
    );
    expect(old.estimate(['Tasigur, the Golden Fang'], 3, { format: 'commander' })).toEqual([]);
  });

  it('a commander seen in the command zone wins over any card of the 99', () => {
    // Sheoldred is a commander of its own archetype, and a card many black decks play.
    const cards = ['Sheoldred, the Apocalypse', 'Thoughtseize', 'Polluted Delta'];
    expect(top(cards)?.name).toBe('Mono-Black Sheoldred, the Apocalypse');
    const pinned = top(cards, ['Tasigur, the Golden Fang']);
    expect(pinned).toMatchObject({ name: 'Sultai Tasigur, the Golden Fang', confidence: 1 });
    expect(pinned?.matchedCards).toContain('Tasigur, the Golden Fang');
  });

  it('a partner pair names its own deck; one shared partner leaves its decks to the evidence', () => {
    expect(top([], ["Kraum, Ludevic's Opus", 'Yoshimaru, Ever Faithful'])?.name).toBe(
      'Jeskai Kraum / Yoshimaru',
    );
    const shared = classifier.estimate([], 3, {
      format: 'commander',
      commanders: ['Yoshimaru, Ever Faithful'],
    });
    expect(shared.map((e) => e.name).sort()).toEqual([
      'Esper Silas Renn / Yoshimaru',
      'Jeskai Kraum / Yoshimaru',
    ]);
    expect(shared.reduce((t, e) => t + e.confidence, 0)).toBeCloseTo(1);
  });

  it('a commander no archetype has: no estimate, rather than a guess from shared staples', () => {
    expect(
      classifier.estimate(['Polluted Delta', 'Brainstorm'], 3, {
        format: 'commander',
        commanders: ['Some Unlisted Legend'],
      }),
    ).toEqual([]);
    // Without the command zone, staples still give the usual modest estimate.
    expect(top(['Polluted Delta', 'Brainstorm'])).toBeDefined();
  });

  it('a scope that names no deck by commander (the bundled seed) ignores them: same estimate', () => {
    const seedLike = classifierOf(
      toCatalogueArchetypes(
        'commander',
        DUEL_COMMANDER.map(({ keyCards: _, ...r }) => r),
      ),
    );
    const cards = ['Thoughtseize', 'Brainstorm'];
    expect(
      seedLike.estimate(cards, 3, { format: 'commander', commanders: ['Tasigur, the Golden Fang'] }),
    ).toEqual(seedLike.estimate(cards, 3, { format: 'commander' }));
  });
});
