import { describe, expect, it } from 'vitest';
import {
  buildCatalogue,
  catalogueSafetyIssues,
  legalityMaskFromScryfall,
  type MetagameSource,
  nextVersion,
  parseMetagameSource,
  ScryfallCollectionSchema,
  serializeCatalogue,
} from '../metagame/build.ts';
import { encodeLegality } from '../metagame/legality.ts';

const source: MetagameSource = {
  source: 'test source',
  formats: {
    standard: [
      {
        id: 'standard-a',
        name: 'A',
        signature: [
          { name: 'New Card', weight: 1 },
          { name: 'Rotated Card', weight: 1 },
          { name: 'Other New Card', weight: 0.5 },
        ],
      },
      {
        id: 'standard-gone',
        name: 'Gone',
        signature: [
          { name: 'Rotated Card', weight: 1 },
          { name: 'Banned Card', weight: 1 },
        ],
      },
    ],
    limited: [
      {
        id: 'limited-x',
        name: 'X',
        signature: [
          { name: 'New Card', weight: 1 },
          { name: 'Forest', weight: 1 },
        ],
      },
    ],
  },
};
const legality = new Map([
  ['New Card', encodeLegality(['standard', 'pioneer'])],
  ['Other New Card', encodeLegality(['standard'])],
  ['Rotated Card', encodeLegality(['pioneer'])],
  ['Banned Card', 0],
]);

describe('catalogue build (weekly refresh)', () => {
  it('drops cards not legal in their format and archetypes left too thin, and reports them', () => {
    const { catalogue, changed, report } = buildCatalogue({ source, legality, today: '2026-12-14' });
    expect(changed).toBe(true);
    expect(catalogue.version).toBe('2026-12-14');
    expect(catalogue.formats.standard?.map((a) => a.id)).toEqual(['standard-a']);
    expect(catalogue.formats.standard?.[0]?.signature.map((c) => c.name)).toEqual([
      'New Card',
      'Other New Card',
    ]);
    expect(catalogue.formats.limited?.[0]?.signature).toHaveLength(2);
    expect(report.droppedArchetypes).toEqual(['standard-gone']);
    expect(report.droppedCards).toContainEqual({ archetypeId: 'standard-gone', card: 'Banned Card' });
    expect(report.unknownCards).toEqual([]);
    expect(Object.keys(catalogue.legality)).toEqual([
      'Banned Card',
      'New Card',
      'Other New Card',
      'Rotated Card',
    ]);
  });

  it('is reproducible: unchanged content keeps the version and the exact bytes', () => {
    const first = buildCatalogue({ source, legality, today: '2026-12-14' });
    const again = buildCatalogue({ source, legality, previous: first.catalogue, today: '2026-12-21' });
    expect(again.changed).toBe(false);
    expect(serializeCatalogue(again.catalogue)).toBe(serializeCatalogue(first.catalogue));
    const updated = buildCatalogue({
      source: { ...source, source: 'new source' },
      legality,
      previous: first.catalogue,
      today: '2026-12-21',
    });
    expect(updated).toMatchObject({ changed: true, catalogue: { version: '2026-12-21' } });
  });

  it('keeps cards without legality data and lists them', () => {
    const { catalogue, report } = buildCatalogue({ source, legality: new Map(), today: '2026-12-14' });
    expect(report.unknownCards).toEqual(['Banned Card', 'New Card', 'Other New Card', 'Rotated Card']);
    expect(catalogue.formats.standard).toHaveLength(2);
  });

  it('numbers a second release of the same day', () => {
    expect(nextVersion('2026-12-14', undefined)).toBe('2026-12-14');
    expect(nextVersion('2026-12-14', '2026-12-07')).toBe('2026-12-14');
    expect(nextVersion('2026-12-14', '2026-12-14')).toBe('2026-12-14.1');
    expect(nextVersion('2026-12-14', '2026-12-14.1')).toBe('2026-12-14.2');
    expect(nextVersion('2026-12-13', '2026-12-14')).toBe('2026-12-14.1');
  });

  it('maps Scryfall legalities (restricted counts as legal) and validates the response shape', () => {
    expect(
      legalityMaskFromScryfall({
        modern: 'legal',
        vintage: 'restricted',
        legacy: 'banned',
        alchemy: 'legal',
        penny: 'legal',
        brawl: 'not_legal',
        gladiator: 'legal',
      }),
    ).toBe(encodeLegality(['modern', 'vintage', 'alchemy', 'penny']));
    expect(
      ScryfallCollectionSchema.safeParse({ data: [{ name: 'X', legalities: {} }], object: 'list' }).success,
    ).toBe(true);
    expect(ScryfallCollectionSchema.safeParse({ data: [{ name: 'X' }] }).success).toBe(false);
  });

  it('validates the source and explains what is wrong', () => {
    expect(parseMetagameSource(source)).toEqual({ ok: true, source });
    const bad = parseMetagameSource({ ...source, extra: true });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/extra/);
  });
});

const archetype = (id: string, cards: string[]) => ({
  id,
  name: id,
  signature: cards.map((name) => ({ name, weight: 1 })),
});
const fullSource: MetagameSource = {
  source: 'feed',
  formats: {
    modern: [
      archetype('modern-a', ['M1', 'M2']),
      archetype('modern-b', ['M3', 'M4']),
      archetype('modern-c', ['M5', 'M6']),
    ],
    pauper: [
      archetype('pauper-a', ['P1', 'P2']),
      archetype('pauper-b', ['P3', 'P4']),
      archetype('pauper-c', ['P5', 'P6']),
    ],
  },
};
const fullLegality = new Map([
  ...['M1', 'M2', 'M3', 'M4', 'M5', 'M6'].map((n) => [n, encodeLegality(['modern'])] as const),
  ...['P1', 'P2', 'P3', 'P4', 'P5', 'P6'].map((n) => [n, encodeLegality(['pauper', 'modern'])] as const),
]);

describe('catalogue build: last known good per format', () => {
  const previous = buildCatalogue({
    source: fullSource,
    legality: fullLegality,
    today: '2026-12-07',
  }).catalogue;

  it('keeps the previous archetypes of a format the source left out or left thin', () => {
    const partial: MetagameSource = {
      source: 'feed',
      formats: { modern: fullSource.formats.modern ?? [], pauper: [archetype('pauper-x', ['P1', 'P2'])] },
    };
    const { catalogue, report } = buildCatalogue({
      source: partial,
      legality: fullLegality,
      previous,
      today: '2026-12-14',
    });
    expect(report.preservedFormats).toEqual(['pauper']);
    expect(catalogue.formats.pauper).toEqual(previous.formats.pauper);
    const missing = buildCatalogue({
      source: { source: 'feed', formats: { modern: fullSource.formats.modern ?? [] } },
      legality: fullLegality,
      previous,
      today: '2026-12-14',
    });
    expect(missing.report.preservedFormats).toEqual(['pauper']);
    expect(serializeCatalogue(missing.catalogue)).toBe(serializeCatalogue(previous));
    expect(missing.changed).toBe(false);
  });

  it('keeps a format whose legality data turned everything illegal, with the last known legality', () => {
    const broken = new Map([...fullLegality].map(([name, mask]) => [name, name.startsWith('P') ? 0 : mask]));
    const { catalogue, report } = buildCatalogue({
      source: fullSource,
      legality: broken,
      previous,
      today: '2026-12-14',
    });
    expect(report.preservedFormats).toEqual(['pauper']);
    expect(catalogue.formats.pauper).toEqual(previous.formats.pauper);
    // Fresh legality wins when known (bans), the previous value fills the gaps.
    expect(catalogue.legality.P1).toBe(0);
  });

  it('accepts a format that shrinks but stays above the threshold, and reports thin new formats', () => {
    const smaller: MetagameSource = {
      source: 'feed',
      formats: {
        modern: [...(fullSource.formats.modern ?? []).slice(0, 3)],
        pauper: [...(fullSource.formats.pauper ?? []), archetype('pauper-d', ['P1', 'P3'])],
        vintage: [archetype('vintage-a', ['V1', 'V2'])],
      },
    };
    const { catalogue, report } = buildCatalogue({
      source: smaller,
      legality: fullLegality,
      previous,
      today: '2026-12-14',
    });
    expect(report.preservedFormats).toEqual([]);
    expect(report.thinFormats).toEqual(['vintage']);
    expect(catalogue.formats.pauper).toHaveLength(4);
    // Formats come out in the contract's order whatever the source order.
    expect(Object.keys(catalogue.formats)).toEqual(['modern', 'vintage', 'pauper']);
  });

  it('flags a catalogue too small or with too little legality data to publish', () => {
    const { catalogue } = buildCatalogue({ source: fullSource, legality: fullLegality, today: '2026-12-14' });
    expect(catalogueSafetyIssues(catalogue, { minTotalArchetypes: 6 })).toEqual([]);
    expect(catalogueSafetyIssues(catalogue)).toEqual(['only 6 archetypes (minimum 40)']);
    const unknown = buildCatalogue({ source: fullSource, legality: new Map(), today: '2026-12-14' });
    expect(catalogueSafetyIssues(unknown.catalogue, { minTotalArchetypes: 1 })).toEqual([
      'legality data for 0% of signature cards (minimum 80%)',
    ]);
  });
});
