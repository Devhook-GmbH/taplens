import { describe, expect, it } from 'vitest';
import { MetagameCatalogueSchema } from '../metagame/catalogue.ts';
import { MetagameClassifier } from '../metagame/classifier.ts';
import {
  LIVE_ARCHETYPES_PER_FORMAT,
  LIVE_SIGNATURE_SIZE,
  liveArchetypes,
  liveFormats,
  liveSignature,
  toCatalogueArchetypes,
  withLiveFormats,
} from '../metagame/endstep-metagame.ts';
import seed from '../metagame/seed-catalogue.json' with { type: 'json' };

/** Shapes as the client's public API sent them on 2026-12-15 (fields we do not read trimmed). */
const formats = {
  provenance: { schemaVersion: 1 },
  formats: [
    { formatId: 'Pauper', derivationVersion: 68, hasRatedPlay: true, registrations: 577670 },
    { formatId: 'Premodern', derivationVersion: 76, registrations: 166125 },
    { formatId: 'duel-commander', derivationVersion: 78, registrations: 119912 },
    { formatId: 'canadian-highlander', derivationVersion: 72, registrations: 10686 },
    { formatId: 'Historic', derivationVersion: 1, registrations: 0 },
    { formatId: 'pauper', derivationVersion: 1, registrations: 5 },
  ],
};
const archetypes = {
  formatId: 'Pauper',
  decks: {
    total: 212,
    page: 1,
    pageSize: 50,
    items: [
      { slug: 'affinity-1a2b3c4d', name: 'Affinity', share: { rate: 0.0899 }, players: 2477 },
      { slug: 'dimir-control-6306a72e', name: 'Dimir Control', share: { rate: 0.092 }, players: 2481 },
      { slug: 'red-madness-0f0f0f0f', name: 'Red Madness', share: null, players: 2291 },
    ],
  },
};
const cards = (list: Array<[string, number | null]>) => ({
  deck: { slug: 'x' },
  withheld: false,
  cards: {
    total: list.length,
    items: list.map(([name, rate]) => ({ name, playRate: rate === null ? null : { count: 1, of: 2, rate } })),
  },
});

describe('liveFormats', () => {
  it('keeps our formats with data, most played first; Duel Commander is commander', () => {
    expect(liveFormats(formats)).toEqual([
      { formatId: 'Pauper', format: 'pauper', derivationVersion: 68, registrations: 577670 },
      { formatId: 'Premodern', format: 'premodern', derivationVersion: 76, registrations: 166125 },
      { formatId: 'duel-commander', format: 'commander', derivationVersion: 78, registrations: 119912 },
    ]);
  });

  it('rejects garbage', () => {
    expect(liveFormats(null)).toEqual([]);
    expect(liveFormats({ formats: 'nope' })).toEqual([]);
    expect(liveFormats({ formats: [{ formatId: 'Modern', registrations: 3 }] })).toEqual([
      { formatId: 'Modern', format: 'modern', derivationVersion: null, registrations: 3 },
    ]);
  });
});

describe('liveArchetypes', () => {
  it('orders by share and caps the list', () => {
    expect(liveArchetypes(archetypes).map((a) => [a.name, a.share])).toEqual([
      ['Dimir Control', 0.092],
      ['Affinity', 0.0899],
      ['Red Madness', 0],
    ]);
    const many = {
      decks: {
        items: Array.from({ length: 60 }, (_, i) => ({
          slug: `a-${i}`,
          name: `A ${i}`,
          share: { rate: i / 100 },
        })),
      },
    };
    expect(liveArchetypes(many)).toHaveLength(LIVE_ARCHETYPES_PER_FORMAT);
    expect(liveArchetypes({ decks: {} })).toEqual([]);
  });
});

describe('liveSignature', () => {
  it('keeps the most played non-basic cards, weight = play rate', () => {
    expect(
      liveSignature(
        cards([
          ['Counterspell', 0.998172681589767],
          ['Island', 0.97],
          ['Snow-Covered Island', 0.9],
          ['Brainstorm', 0.64],
          ['counterspell', 0.5],
          ['Campfire', 0.19],
          ['Weird', null],
        ]),
      ),
    ).toEqual([
      { name: 'Counterspell', weight: 0.998 },
      { name: 'Brainstorm', weight: 0.64 },
    ]);
    const long = cards(Array.from({ length: 50 }, (_, i) => [`Card ${i}`, 1 - i / 100] as [string, number]));
    expect(liveSignature(long)).toHaveLength(LIVE_SIGNATURE_SIZE);
    expect(liveSignature({ cards: { items: 'x' } })).toEqual([]);
  });
});

const sig = (...names: string[]) => names.map((name) => ({ name, weight: 0.9 }));

describe('toCatalogueArchetypes', () => {
  it('builds valid archetypes with ids in the curated scheme; a same-name archetype gets the slug suffix', () => {
    const list = toCatalogueArchetypes('pauper', [
      {
        slug: 'azorius-ephemerate-12ab',
        name: 'Azorius Ephemerate',
        share: 0.05,
        signature: sig('A', 'B', 'C'),
      },
      {
        slug: 'azorius-ephemerate-99ff',
        name: 'Azorius Ephemerate',
        share: 0.01,
        signature: sig('A', 'B', 'D'),
      },
      { slug: 'tiny-00', name: 'Tiny', share: 0.001, signature: sig('A', 'B') },
      { slug: 'é-01', name: 'Éclair Rouge!', share: 0, signature: sig('E', 'F', 'G') },
    ]);
    expect(list.map((a) => [a.id, a.share])).toEqual([
      ['pauper-azorius-ephemerate', 0.05],
      ['pauper-azorius-ephemerate-99ff', 0.01],
      ['pauper-eclair-rouge', undefined],
    ]);
  });
});

describe('withLiveFormats', () => {
  const catalogue = MetagameCatalogueSchema.parse(seed);
  const live = toCatalogueArchetypes('premodern', [
    {
      slug: 'uw-control-1',
      name: 'UW Control',
      share: 0.2,
      signature: sig('Swords to Plowshares', 'Counterspell', 'Exalted Angel', 'Brainstorm'),
    },
    {
      slug: 'goblins-2',
      name: 'Goblins',
      share: 0.15,
      signature: sig('Goblin Lackey', 'Goblin Matron', 'Goblin Ringleader'),
    },
    {
      slug: 'elves-3',
      name: 'Elves',
      share: 0.1,
      signature: sig('Llanowar Elves', 'Priest of Titania', 'Quirion Ranger'),
    },
  ]);

  it("replaces a format's archetypes, keeps every other format and the legality table", () => {
    const merged = withLiveFormats(catalogue, { premodern: live });
    expect(MetagameCatalogueSchema.safeParse(merged).success).toBe(true);
    expect(merged.formats.premodern?.map((a) => a.name)).toEqual(['UW Control', 'Goblins', 'Elves']);
    expect(merged.formats.pauper).toEqual(catalogue.formats.pauper);
    expect(merged.legality).toBe(catalogue.legality);
    expect(merged.version).toBe(catalogue.version);
    expect(merged.source).toContain('endstep.cc');
    // The opponent of the Premodern repro: a UW control shell, no more "Terrageddon".
    const [top] = new MetagameClassifier(merged).estimate(
      ['Swords to Plowshares', 'Counterspell', 'Tundra', 'Brainstorm', 'Exalted Angel'],
      1,
      { format: 'premodern' },
    );
    expect(top?.name).toBe('UW Control');
  });

  it('keeps the catalogue when a format has too few archetypes', () => {
    expect(withLiveFormats(catalogue, { premodern: live.slice(0, 2) })).toBe(catalogue);
    expect(withLiveFormats(catalogue, {})).toBe(catalogue);
  });
});

describe('one odd item never costs the whole list', () => {
  it('skips an archetype or a card with an out-of-range value', () => {
    expect(
      liveArchetypes({
        decks: {
          items: [
            { slug: 'a-1', name: 'A', share: { rate: -1 } },
            { slug: 'b-2', name: 'B', share: { rate: 0.1 } },
            'junk',
          ],
        },
      }).map((a) => a.name),
    ).toEqual(['B']);
    expect(
      liveSignature(
        cards([
          ['Bad', -0.5],
          ['Good', 0.7],
        ]),
      ),
    ).toEqual([{ name: 'Good', weight: 0.7 }]);
  });
});
