/**
 * Weekly metagame catalogue refresh (ADR-0019). Reproducible: same source + same legality ⇒
 * byte-identical output, and the version moves only when the content does.
 *
 *   node scripts/metagame/refresh.ts            # write the seed + published copy if changed
 *   node scripts/metagame/refresh.ts --check    # fail if either file is stale or invalid (CI)
 *
 * Inputs: the curated archetype signatures in scripts/metagame/archetypes.source.json (reviewed in
 * Git), or a licensed feed with the same JSON shape at METAGAME_SOURCE_URL (optional GitHub Variable).
 * Card legality comes from Scryfall's public API (collection endpoint, ≤ 75 cards per request, well
 * within its rate limits). Nothing here runs in the extension: players' browsers never contact a
 * third-party site; they only read the published copy from our own domain, at most once a day.
 * Outputs (identical): packages/shared/src/metagame/seed-catalogue.json (bundled offline seed) and
 * apps/web/public/meta/archetypes.json (served by the landing page).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildCatalogue,
  legalityMaskFromScryfall,
  type MetagameSource,
  parseMetagameSource,
  ScryfallCollectionSchema,
  serializeCatalogue,
} from '../../packages/shared/src/metagame/build.ts';
import { cardKey, isBasicLand } from '../../packages/shared/src/metagame/card-key.ts';
import { MetagameCatalogueSchema } from '../../packages/shared/src/metagame/catalogue.ts';

/** Third-party API (public, documented): an integration constant, not our configuration. */
const SCRYFALL_COLLECTION = 'https://api.scryfall.com/cards/collection';
const SCRYFALL_BATCH = 75;
const SCRYFALL_PAUSE_MS = 120;
const USER_AGENT = 'TapLensMetagameRefresh/1.0';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SOURCE_FILE = path.join(root, 'scripts/metagame/archetypes.source.json');
const OUTPUTS = [
  path.join(root, 'packages/shared/src/metagame/seed-catalogue.json'),
  path.join(root, 'apps/web/public/meta/archetypes.json'),
];

const readJson = (file: string): unknown => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
};

const loadSource = async (): Promise<MetagameSource> => {
  const url = process.env.METAGAME_SOURCE_URL?.trim();
  const raw = url
    ? await fetch(url, { headers: { accept: 'application/json', 'user-agent': USER_AGENT } }).then((r) => {
        if (!r.ok) throw new Error(`metagame source: HTTP ${r.status}`);
        return r.json();
      })
    : readJson(SOURCE_FILE);
  const parsed = parseMetagameSource(raw);
  if (!parsed.ok) throw new Error(`metagame source invalid:\n${parsed.error}`);
  return parsed.source;
};

const fetchLegality = async (names: readonly string[]): Promise<Map<string, number>> => {
  const legality = new Map<string, number>();
  for (let i = 0; i < names.length; i += SCRYFALL_BATCH) {
    const batch = names.slice(i, i + SCRYFALL_BATCH);
    const response = await fetch(SCRYFALL_COLLECTION, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': USER_AGENT },
      body: JSON.stringify({ identifiers: batch.map((name) => ({ name })) }),
    });
    if (!response.ok) throw new Error(`Scryfall: HTTP ${response.status}`);
    const parsed = ScryfallCollectionSchema.safeParse(await response.json());
    if (!parsed.success) throw new Error('Scryfall: unexpected response shape');
    const requested = new Map(batch.map((name) => [cardKey(name), name]));
    for (const card of parsed.data.data) {
      const name = requested.get(cardKey(card.name));
      if (name) legality.set(name, legalityMaskFromScryfall(card.legalities));
    }
    await new Promise((resolve) => setTimeout(resolve, SCRYFALL_PAUSE_MS));
  }
  return legality;
};

const main = async () => {
  const check = process.argv.includes('--check');
  const source = await loadSource();
  const names = [
    ...new Set(
      Object.values(source.formats).flatMap((list) =>
        (list ?? []).flatMap((a) => a.signature.map((c) => c.name)),
      ),
    ),
  ]
    .filter((name) => !isBasicLand(name))
    .sort();
  const previousRaw = readJson(OUTPUTS[0] as string);
  const previous = MetagameCatalogueSchema.safeParse(previousRaw);
  const legality = await fetchLegality(names);
  const { catalogue, changed, report } = buildCatalogue({
    source,
    legality,
    previous: previous.success ? previous.data : undefined,
    today: new Date().toISOString().slice(0, 10),
  });

  for (const { archetypeId, card } of report.droppedCards)
    console.log(`dropped (not legal in its format): ${archetypeId} › ${card}`);
  for (const id of report.droppedArchetypes) console.log(`dropped archetype (too few legal cards): ${id}`);
  for (const card of report.unknownCards) console.warn(`::warning::no legality data for "${card}"`);

  const text = serializeCatalogue(catalogue);
  const stale = OUTPUTS.filter((file) => {
    try {
      return readFileSync(file, 'utf8') !== text;
    } catch {
      return true;
    }
  });
  if (check) {
    if (changed || stale.length > 0) {
      console.error(
        `::error::metagame catalogue is stale: ${stale.map((f) => path.relative(root, f)).join(', ')}`,
      );
      process.exit(1);
    }
    console.log(`metagame catalogue ${catalogue.version} is up to date`);
    return;
  }
  for (const file of stale) writeFileSync(file, text);
  console.log(
    stale.length > 0
      ? `metagame catalogue ${catalogue.version} written (${names.length} cards, ${report.unknownCards.length} without legality)`
      : `metagame catalogue ${catalogue.version} unchanged`,
  );
};

main().catch((error: unknown) => {
  console.error(`::error::${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
