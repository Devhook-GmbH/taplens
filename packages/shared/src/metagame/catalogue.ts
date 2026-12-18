import * as z from 'zod/mini';
import type { Archetype } from '../schemas/archetype.ts';
import { CardNameSchema, FormatSchema } from '../schemas/card.ts';
import { type FormatName, isFormat } from '../schemas/formats.ts';
import { LEGALITY_MAX } from './legality.ts';

/**
 * Versioned, format-partitioned metagame catalogue (ADR-0019). The same document is bundled with
 * the extension (offline seed), published by the landing page at /meta/archetypes.json (refreshed
 * weekly by .github/workflows/update-metagame.yml) and cached by the extension in storage.local.
 * Built by scripts/metagame/refresh.ts; validated at every trust boundary with this schema.
 */
export const CATALOGUE_SCHEMA_VERSION = 1 as const;
/**
 * 2000: a Commander format of the client's live metagame lists every deck by its commander(s)
 * (ADR-0048; Duel Commander, rated + casual, 573 on 2026-12-18, ADR-0054); every other format keeps
 * far fewer. A ceiling against runaway data, not a cut. The catalogue published on our site stays
 * well under 80 per format while a supported extension checks 80 (0.5.0 and older check 500).
 */
export const MAX_CATALOGUE_ARCHETYPES_PER_FORMAT = 2_000;
/** Cards of one signature at most. */
export const MAX_SIGNATURE_CARDS = 60;
export const MAX_CATALOGUE_LEGALITY_ENTRIES = 6_000;

/**
 * Forward compatibility: a newer catalogue may add formats or legality bits. A released extension
 * drops the format keys it does not know and ignores unknown bits instead of rejecting the whole
 * document, so it keeps adopting newer catalogues after the contract grows (append-only).
 */
const KnownFormatsOnly = z.pipe(
  z.record(z.string(), z.unknown()),
  z.transform((formats) => Object.fromEntries(Object.entries(formats).filter(([key]) => isFormat(key)))),
);
const LEGALITY_BIT_LIMIT = 0x7fff_ffff;
const LegalityMaskSchema = z.pipe(
  z.number().check(z.int(), z.gte(0), z.lte(LEGALITY_BIT_LIMIT)),
  z.transform((mask) => mask & LEGALITY_MAX),
);

const ArchetypeIdSchema = z.string().check(z.maxLength(80), z.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/));

export const CatalogueArchetypeSchema = z.strictObject({
  id: ArchetypeIdSchema,
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(80)),
  /** Share of the format's metagame in [0, 1] (classifier prior); absent = uniform. */
  share: z.optional(z.number().check(z.gte(0), z.lte(1))),
  /** Characteristic cards; weight ∈ (0, 1] = how strongly a card points to the archetype. */
  signature: z
    .array(z.strictObject({ name: CardNameSchema, weight: z.number().check(z.gt(0), z.lte(1)) }))
    .check(z.minLength(1), z.maxLength(MAX_SIGNATURE_CARDS)),
  /**
   * Commander, Brawl: the card(s) the deck starts with in the command zone (a partner pair, or a
   * commander and its background) — the deck's identity (ADR-0046). Written only by the extension
   * from the client's live metagame (its local cache). The catalogue published on our site must not
   * carry it while a supported extension predates it: this object is strict, so an older client
   * would reject the whole document.
   */
  // 2 = MAX_COMMAND_ZONE_CARDS (domain/command-zone.ts), not imported: it would pull that module and
  // its deck-list helpers into every bundle that validates a catalogue.
  commanders: z.optional(z.array(CardNameSchema).check(z.minLength(1), z.maxLength(2))),
});
export type CatalogueArchetype = z.infer<typeof CatalogueArchetypeSchema>;

export const MetagameCatalogueSchema = z
  .strictObject({
    schemaVersion: z.literal(CATALOGUE_SCHEMA_VERSION),
    /** Release of the data, `YYYY-MM-DD` (optionally `.n` for a second release that day). Ordered. */
    version: z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}(?:\.\d{1,3})?$/)),
    /** Where the archetype definitions came from (free text, shown in the dashboard). */
    source: z.string().check(z.trim(), z.minLength(1), z.maxLength(200)),
    /** Unknown format keys (added by a newer contract) are dropped, not rejected. */
    formats: z.pipe(
      KnownFormatsOnly,
      z.partialRecord(
        FormatSchema,
        z.array(CatalogueArchetypeSchema).check(z.maxLength(MAX_CATALOGUE_ARCHETYPES_PER_FORMAT)),
      ),
    ),
    /** Legality bitmask (legality.ts) by card name, for format inference; unknown bits ignored. */
    legality: z.record(CardNameSchema, LegalityMaskSchema).check(
      z.refine((map) => Object.keys(map).length <= MAX_CATALOGUE_LEGALITY_ENTRIES, {
        message: `at most ${MAX_CATALOGUE_LEGALITY_ENTRIES} legality entries`,
      }),
    ),
  })
  .check(
    z.refine(
      (catalogue) => {
        const ids = Object.values(catalogue.formats).flatMap((list) => (list ?? []).map((a) => a.id));
        return new Set(ids).size === ids.length;
      },
      { message: 'archetype ids must be unique across formats' },
    ),
  );
export type MetagameCatalogue = z.infer<typeof MetagameCatalogueSchema>;

/** Archetypes of one format (or of every format), in the shape the rest of the domain uses. */
export const catalogueArchetypes = (catalogue: MetagameCatalogue, format?: FormatName): Archetype[] =>
  (Object.entries(catalogue.formats) as Array<[FormatName, CatalogueArchetype[] | undefined]>)
    .filter(([f]) => format === undefined || f === format)
    .flatMap(([f, list]) =>
      (list ?? []).map((a) => ({ id: a.id, name: a.name, format: f, signature: a.signature })),
    );

/** The format an archetype id belongs to (ids are unique across formats), or undefined. */
export const archetypeFormat = (catalogue: MetagameCatalogue, archetypeId: string): FormatName | undefined =>
  (Object.entries(catalogue.formats) as Array<[FormatName, CatalogueArchetype[] | undefined]>).find(
    ([, list]) => list?.some((a) => a.id === archetypeId),
  )?.[0];

/** Releases compare by version string (`YYYY-MM-DD[.n]`, numeric suffix). */
export const compareCatalogueVersions = (a: string, b: string): number => {
  const [dayA = '', nA = '0'] = a.split('.');
  const [dayB = '', nB = '0'] = b.split('.');
  return dayA === dayB ? Number(nA) - Number(nB) : dayA < dayB ? -1 : 1;
};

/** The catalogue to use: the cached remote copy only when it is valid and newer than the bundled one. */
export const newestCatalogue = (bundled: MetagameCatalogue, cached: unknown): MetagameCatalogue => {
  const parsed = MetagameCatalogueSchema.safeParse(cached);
  return parsed.success && compareCatalogueVersions(parsed.data.version, bundled.version) > 0
    ? parsed.data
    : bundled;
};
