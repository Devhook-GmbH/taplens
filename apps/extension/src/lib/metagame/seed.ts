import {
  type Archetype,
  catalogueArchetypes,
  type MetagameCatalogue,
  MetagameCatalogueSchema,
} from '@taplens/shared';
import seed from '@taplens/shared/metagame/seed-catalogue.json' with { type: 'json' };

/**
 * The bundled seed catalogue as a module, for tests and the store-screenshot scenario only. The
 * extension itself reads it as a public asset (meta/archetypes.json) through the background: never
 * import this from an entrypoint (it would put ~40 KB of data into a JS chunk).
 */
export const seedCatalogue: MetagameCatalogue = MetagameCatalogueSchema.parse(seed);
export const seedArchetypes: Archetype[] = catalogueArchetypes(seedCatalogue);
