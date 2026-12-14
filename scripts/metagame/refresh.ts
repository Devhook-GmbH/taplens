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
 *
 * Fail-safe (packages/shared/src/metagame/refresh-plan.ts): a feed or Scryfall that is down, times
 * out, answers 403/429/5xx or sends garbage, or a result under the safety thresholds, leaves both
 * files untouched and exits 0 with a warning, so the site keeps serving the last known good
 * catalogue. A partial feed keeps the previous archetypes of the formats it left thin. Files are
 * replaced atomically (temp file + rename), never half-written.
 */
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  legalityMaskFromScryfall,
  type MetagameSource,
  parseMetagameSource,
  ScryfallCollectionSchema,
  serializeCatalogue,
} from '../../packages/shared/src/metagame/build.ts';
import { cardKey } from '../../packages/shared/src/metagame/card-key.ts';
import { MetagameCatalogueSchema } from '../../packages/shared/src/metagame/catalogue.ts';
import {
  planCatalogueRefresh,
  requestJson,
  UpstreamError,
} from '../../packages/shared/src/metagame/refresh-plan.ts';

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

/** GitHub annotation (listed on the run's summary page); never prints configuration values. */
const warn = (message: string) => console.warn(`::warning::${message}`);

const loadSource = async (): Promise<MetagameSource> => {
  const url = process.env.METAGAME_SOURCE_URL?.trim();
  if (!url) {
    // The curated file is ours: an invalid one is a bug to fix, not an outage to ride out.
    const parsed = parseMetagameSource(readJson(SOURCE_FILE));
    if (!parsed.ok) throw new Error(`metagame source invalid:\n${parsed.error}`);
    return parsed.source;
  }
  const raw = await requestJson(fetch, url, {
    upstream: 'metagame feed',
    init: { headers: { accept: 'application/json', 'user-agent': USER_AGENT } },
  });
  const parsed = parseMetagameSource(raw);
  if (!parsed.ok) throw new UpstreamError('metagame feed', 'invalid');
  return parsed.source;
};

const fetchLegality = async (names: readonly string[]): Promise<Map<string, number>> => {
  const legality = new Map<string, number>();
  for (let i = 0; i < names.length; i += SCRYFALL_BATCH) {
    const batch = names.slice(i, i + SCRYFALL_BATCH);
    const raw = await requestJson(fetch, SCRYFALL_COLLECTION, {
      upstream: 'Scryfall',
      init: {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': USER_AGENT },
        body: JSON.stringify({ identifiers: batch.map((name) => ({ name })) }),
      },
    });
    const parsed = ScryfallCollectionSchema.safeParse(raw);
    if (!parsed.success) throw new UpstreamError('Scryfall', 'invalid');
    const requested = new Map(batch.map((name) => [cardKey(name), name]));
    for (const card of parsed.data.data) {
      const name = requested.get(cardKey(card.name));
      if (name) legality.set(name, legalityMaskFromScryfall(card.legalities));
    }
    await new Promise((resolve) => setTimeout(resolve, SCRYFALL_PAUSE_MS));
  }
  return legality;
};

/** Writes every file to a sibling temp file first, then renames: readers never see a partial file. */
const writeAtomically = (files: readonly string[], text: string) => {
  const temps = files.map((file) =>
    path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`),
  );
  try {
    for (const temp of temps) writeFileSync(temp, text);
    for (const [i, file] of files.entries()) renameSync(temps[i] as string, file);
  } finally {
    for (const temp of temps) rmSync(temp, { force: true });
  }
};

const main = async () => {
  const check = process.argv.includes('--check');
  const previous = MetagameCatalogueSchema.safeParse(readJson(OUTPUTS[0] as string));
  if (!previous.success)
    warn('the current seed catalogue is missing or invalid: no snapshot to fall back on');
  const outcome = await planCatalogueRefresh({
    loadSource,
    fetchLegality,
    previous: previous.success ? previous.data : undefined,
    today: new Date().toISOString().slice(0, 10),
  });

  if (outcome.kind === 'kept') {
    for (const reason of outcome.reasons) warn(`metagame refresh skipped: ${reason}`);
    if (check) {
      console.error('::error::cannot verify the metagame catalogue (see warnings above)');
      process.exit(1);
    }
    console.log('Keeping the last valid catalogue: no file was changed.');
    return;
  }

  const { catalogue, report, cardCount } = outcome;
  for (const { archetypeId, card } of report.droppedCards)
    console.log(`dropped (not legal in its format): ${archetypeId} › ${card}`);
  for (const id of report.droppedArchetypes) console.log(`dropped archetype (too few legal cards): ${id}`);
  for (const card of report.unknownCards) warn(`no legality data for "${card}"`);
  for (const format of report.preservedFormats)
    warn(`format ${format}: new data below the safety threshold, kept the previous archetypes`);
  for (const format of report.thinFormats)
    warn(`format ${format}: fewer archetypes than the safety threshold`);

  const text = serializeCatalogue(catalogue);
  const stale = OUTPUTS.filter((file) => {
    try {
      return readFileSync(file, 'utf8') !== text;
    } catch {
      return true;
    }
  });
  if (check) {
    if (outcome.kind === 'updated' || stale.length > 0) {
      console.error(
        `::error::metagame catalogue is stale: ${stale.map((f) => path.relative(root, f)).join(', ')}`,
      );
      process.exit(1);
    }
    console.log(`metagame catalogue ${catalogue.version} is up to date`);
    return;
  }
  if (stale.length > 0) writeAtomically(stale, text);
  console.log(
    stale.length > 0
      ? `metagame catalogue ${catalogue.version} written (${cardCount} cards, ${report.unknownCards.length} without legality, ${text.length} bytes)`
      : `metagame catalogue ${catalogue.version} unchanged`,
  );
};

main().catch((error: unknown) => {
  console.error(`::error::${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
