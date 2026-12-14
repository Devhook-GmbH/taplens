import * as z from 'zod/mini';
import { FormatSchema } from '../schemas/card.ts';
import type { FormatName } from '../schemas/formats.ts';
import { useEnglishErrors } from '../zod.ts';
import { cardKey, isBasicLand } from './card-key.ts';
import {
  CATALOGUE_SCHEMA_VERSION,
  type CatalogueArchetype,
  CatalogueArchetypeSchema,
  compareCatalogueVersions,
  MAX_CATALOGUE_ARCHETYPES_PER_FORMAT,
  type MetagameCatalogue,
  MetagameCatalogueSchema,
} from './catalogue.ts';
import { isLegalIn, LEGALITY_BITS, type LegalityFormat } from './legality.ts';

/**
 * Pure steps of the weekly catalogue refresh (scripts/metagame/refresh.ts does the I/O). Same input ⇒
 * byte-identical output: the version changes only when the content does, so a run with nothing new
 * produces no diff and no commit.
 */

/** Curated archetype definitions (reviewed in Git), or a licensed feed with the same shape. */
export const MetagameSourceSchema = z.strictObject({
  source: z.string().check(z.trim(), z.minLength(1), z.maxLength(200)),
  formats: z.partialRecord(
    FormatSchema,
    z.array(CatalogueArchetypeSchema).check(z.maxLength(MAX_CATALOGUE_ARCHETYPES_PER_FORMAT)),
  ),
});
export type MetagameSource = z.infer<typeof MetagameSourceSchema>;

/** Parses a source document; the error lists issue paths and rule descriptions only. */
export const parseMetagameSource = (
  raw: unknown,
): { ok: true; source: MetagameSource } | { ok: false; error: string } => {
  useEnglishErrors();
  const parsed = MetagameSourceSchema.safeParse(raw);
  return parsed.success
    ? { ok: true, source: parsed.data }
    : { ok: false, error: z.prettifyError(parsed.error) };
};

/** Response of Scryfall's `POST /cards/collection` (only the fields we read). */
export const ScryfallCollectionSchema = z.looseObject({
  data: z.array(z.looseObject({ name: z.string(), legalities: z.record(z.string(), z.string()) })),
  not_found: z.optional(z.array(z.unknown())),
});

/** Scryfall's `legalities` object of one card → our bitmask. "restricted" (Vintage) counts as legal. */
export const legalityMaskFromScryfall = (legalities: Readonly<Record<string, string>>): number => {
  let mask = 0;
  for (const [format, bit] of Object.entries(LEGALITY_BITS)) {
    const status = legalities[format];
    if (status === 'legal' || status === 'restricted') mask |= bit;
  }
  return mask;
};

export interface BuildReport {
  /** Signature cards dropped because they are not legal in the archetype's format (rotation, bans). */
  readonly droppedCards: ReadonlyArray<{ archetypeId: string; card: string }>;
  /** Archetypes dropped because fewer than MIN_SIGNATURE cards were left. */
  readonly droppedArchetypes: readonly string[];
  /** Cards with no legality data (misspelled or unknown to the legality source). */
  readonly unknownCards: readonly string[];
}

export const MIN_SIGNATURE = 2;

const sortedRecord = (record: Readonly<Record<string, number>>): Record<string, number> =>
  Object.fromEntries(Object.entries(record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

const sameContent = (a: MetagameCatalogue, b: MetagameCatalogue): boolean =>
  JSON.stringify({ s: a.source, f: a.formats, l: a.legality }) ===
  JSON.stringify({ s: b.source, f: b.formats, l: b.legality });

/** Next version for `today` (`YYYY-MM-DD`), after `previous`. */
export const nextVersion = (today: string, previous: string | undefined): string => {
  if (!previous || compareCatalogueVersions(today, previous) > 0) return today;
  const [day = today, n = '0'] = previous.split('.');
  return day === today ? `${today}.${Number(n) + 1}` : `${previous}.1`;
};

/**
 * Builds the catalogue: keeps, per archetype, only signature cards legal in its format (when the
 * legality of the card is known), drops archetypes left with fewer than MIN_SIGNATURE cards, records
 * legality for every signature card. `legality` maps card names (any spelling) to bitmasks.
 */
export const buildCatalogue = (input: {
  readonly source: MetagameSource;
  readonly legality: ReadonlyMap<string, number>;
  readonly previous?: MetagameCatalogue | undefined;
  /** UTC date of the run, `YYYY-MM-DD`. */
  readonly today: string;
}): { catalogue: MetagameCatalogue; changed: boolean; report: BuildReport } => {
  const byKey = new Map([...input.legality].map(([name, mask]) => [cardKey(name), mask]));
  const droppedCards: Array<{ archetypeId: string; card: string }> = [];
  const droppedArchetypes: string[] = [];
  const unknown = new Set<string>();
  const legality: Record<string, number> = {};

  const formats: Partial<Record<FormatName, CatalogueArchetype[]>> = {};
  for (const [format, list] of Object.entries(input.source.formats) as Array<
    [FormatName, CatalogueArchetype[] | undefined]
  >) {
    const checkable = format in LEGALITY_BITS;
    const kept: CatalogueArchetype[] = [];
    for (const archetype of list ?? []) {
      const signature = archetype.signature.filter((card) => {
        const mask = byKey.get(cardKey(card.name));
        if (mask === undefined) {
          if (!isBasicLand(card.name)) unknown.add(card.name);
          return true;
        }
        legality[card.name] = mask;
        if (!checkable || isLegalIn(mask, format as LegalityFormat)) return true;
        droppedCards.push({ archetypeId: archetype.id, card: card.name });
        return false;
      });
      if (signature.length < MIN_SIGNATURE) droppedArchetypes.push(archetype.id);
      else kept.push({ ...archetype, signature });
    }
    if (kept.length > 0) formats[format] = kept;
  }

  const draft: MetagameCatalogue = {
    schemaVersion: CATALOGUE_SCHEMA_VERSION,
    version: input.previous?.version ?? input.today,
    source: input.source.source,
    formats,
    legality: sortedRecord(legality),
  };
  const changed = !input.previous || !sameContent(draft, input.previous);
  const catalogue = MetagameCatalogueSchema.parse({
    ...draft,
    version: changed ? nextVersion(input.today, input.previous?.version) : draft.version,
  });
  return {
    catalogue,
    changed,
    report: { droppedCards, droppedArchetypes, unknownCards: [...unknown].sort() },
  };
};

/** Stable serialisation shared by the seed and the published file (2-space JSON, final newline). */
export const serializeCatalogue = (catalogue: MetagameCatalogue): string =>
  `${JSON.stringify(catalogue, null, 2)}\n`;
