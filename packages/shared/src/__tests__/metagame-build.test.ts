import { describe, expect, it } from 'vitest';
import {
  buildCatalogue,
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
