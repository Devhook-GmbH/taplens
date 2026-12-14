import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MIN_ARCHETYPES_PER_FORMAT } from '../metagame/build.ts';
import { cardKey, isBasicLand } from '../metagame/card-key.ts';
import {
  catalogueArchetypes,
  compareCatalogueVersions,
  type MetagameCatalogue,
  MetagameCatalogueSchema,
  newestCatalogue,
} from '../metagame/catalogue.ts';
import { encodeLegality, isLegalIn, LEGALITY_BITS, LEGALITY_MAX } from '../metagame/legality.ts';
import seed from '../metagame/seed-catalogue.json' with { type: 'json' };
import { FORMAT_LABELS, FORMATS, formatDisplayName } from '../schemas/formats.ts';

const root = path.resolve(import.meta.dirname, '../../../..');

const tinyCatalogue = (overrides: Partial<MetagameCatalogue> = {}): MetagameCatalogue => ({
  schemaVersion: 1,
  version: '2026-12-01',
  source: 'test',
  formats: {
    modern: [
      { id: 'modern-burn', name: 'Burn', signature: [{ name: 'Goblin Guide', weight: 1 }] },
      { id: 'modern-tron', name: 'Tron', signature: [{ name: "Urza's Tower", weight: 1 }] },
    ],
  },
  legality: { 'Goblin Guide': encodeLegality(['modern', 'legacy', 'vintage']) },
  ...overrides,
});

describe('card keys', () => {
  it('ignore case, apostrophe style, spacing and the back face', () => {
    expect(cardKey('  Urza’s   Tower ')).toBe("urza's tower");
    expect(cardKey('Fable of the Mirror-Breaker // Reflection of Kiki-Jiki')).toBe(
      'fable of the mirror-breaker',
    );
    expect(cardKey('“Ach! Hans, Run!”')).toBe('"ach! hans, run!"');
  });

  it('recognise basic lands, snow included', () => {
    expect(isBasicLand('Snow-Covered Island')).toBe(true);
    expect(isBasicLand('Wastes')).toBe(true);
    expect(isBasicLand('Tropical Island')).toBe(false);
  });
});

describe('legality bitmask', () => {
  it('encodes and tests formats; the maximum covers every bit', () => {
    const mask = encodeLegality(['modern', 'pauper']);
    expect(isLegalIn(mask, 'modern')).toBe(true);
    expect(isLegalIn(mask, 'standard')).toBe(false);
    expect(LEGALITY_MAX).toBe(Object.values(LEGALITY_BITS).reduce((a, b) => a | b, 0));
  });
});

describe('metagame catalogue contract', () => {
  it('the bundled seed is valid, covers every constructed format and has legality for its cards', () => {
    const catalogue = MetagameCatalogueSchema.parse(seed);
    const constructed = FORMATS.filter((f) => f !== 'limited' && f !== 'other');
    expect(constructed).toEqual([
      'standard',
      'pioneer',
      'modern',
      'legacy',
      'vintage',
      'pauper',
      'commander',
      'brawl',
      'historic',
      'timeless',
      'alchemy',
      'premodern',
      'penny',
    ]);
    for (const format of constructed)
      expect(catalogue.formats[format]?.length ?? 0, format).toBeGreaterThanOrEqual(
        MIN_ARCHETYPES_PER_FORMAT,
      );
    expect(Object.keys(catalogue.legality).length).toBeGreaterThan(300);
    // Every signature card has legality data (the refresh fetched all of them).
    for (const card of catalogueArchetypes(catalogue).flatMap((a) => a.signature.map((c) => c.name)))
      if (!isBasicLand(card)) expect(catalogue.legality[card], card).toBeDefined();
  });

  it('stays light: the seed is data shipped with the extension and fetched daily', () => {
    const bytes = readFileSync(path.join(root, 'apps/web/public/meta/archetypes.json')).byteLength;
    expect(bytes).toBeLessThan(128 * 1024);
  });

  it('has a legality bit for every constructed format and a display name for every format', () => {
    expect(Object.keys(LEGALITY_BITS).sort()).toEqual(
      FORMATS.filter((f) => f !== 'limited' && f !== 'other').sort(),
    );
    expect(Object.keys(FORMAT_LABELS)).toEqual([...FORMATS]);
    expect(formatDisplayName('penny')).toBe('Penny Dreadful');
    expect(formatDisplayName('historic')).toBe('Historic');
    expect(formatDisplayName('someday')).toBe('Someday');
  });

  it('the published copy is byte-identical to the seed (scripts/metagame/refresh.ts writes both)', () => {
    const seedText = readFileSync(
      path.join(root, 'packages/shared/src/metagame/seed-catalogue.json'),
      'utf8',
    );
    const published = readFileSync(path.join(root, 'apps/web/public/meta/archetypes.json'), 'utf8');
    expect(published).toBe(seedText);
  });

  it('rejects unknown keys, duplicate ids, bad versions, bad weights and invalid legality', () => {
    const ok = tinyCatalogue();
    expect(MetagameCatalogueSchema.safeParse(ok).success).toBe(true);
    const bad: unknown[] = [
      { ...ok, extra: 1 },
      { ...ok, schemaVersion: 2 },
      { ...ok, version: 'latest' },
      { ...ok, formats: { modern: [...(ok.formats.modern ?? []), ok.formats.modern?.[0]] } },
      { ...ok, formats: { modern: [{ id: 'X Bad', name: 'x', signature: [{ name: 'a', weight: 1 }] }] } },
      { ...ok, formats: { modern: [{ id: 'x', name: 'x', signature: [{ name: 'a', weight: 0 }] }] } },
      { ...ok, legality: { a: -1 } },
      { ...ok, legality: { a: 1.5 } },
      { ...ok, legality: { a: 2 ** 31 } },
      { ...ok, legality: Object.fromEntries(Array.from({ length: 6001 }, (_, i) => [`c${i}`, 1])) },
    ];
    for (const value of bad) expect(MetagameCatalogueSchema.safeParse(value).success).toBe(false);
  });

  it('is forward compatible: drops unknown formats and ignores unknown legality bits', () => {
    const ok = tinyCatalogue();
    const parsed = MetagameCatalogueSchema.parse({
      ...ok,
      formats: { ...ok.formats, notAFormatYet: [{ anything: true }] },
      legality: { a: (LEGALITY_MAX + 1) | LEGALITY_BITS.modern },
    });
    expect(Object.keys(parsed.formats)).toEqual(['modern']);
    expect(parsed.legality.a).toBe(LEGALITY_BITS.modern);
  });

  it('flattens archetypes per format', () => {
    expect(catalogueArchetypes(tinyCatalogue()).map((a) => a.format)).toEqual(['modern', 'modern']);
    expect(catalogueArchetypes(tinyCatalogue(), 'pauper')).toEqual([]);
  });

  it('orders versions and keeps the bundled catalogue unless the cached one is valid and newer', () => {
    expect(compareCatalogueVersions('2026-12-08', '2026-12-01')).toBeGreaterThan(0);
    expect(compareCatalogueVersions('2026-12-08.2', '2026-12-08.10')).toBeLessThan(0);
    expect(compareCatalogueVersions('2026-12-08', '2026-12-08')).toBe(0);
    const bundled = tinyCatalogue();
    const newer = tinyCatalogue({ version: '2026-12-08' });
    expect(newestCatalogue(bundled, newer)).toEqual(newer);
    expect(newestCatalogue(bundled, tinyCatalogue({ version: '2026-11-01' }))).toBe(bundled);
    expect(newestCatalogue(bundled, { ...newer, legality: 'corrupt' })).toBe(bundled);
    expect(newestCatalogue(bundled, null)).toBe(bundled);
  });
});
