import * as z from 'zod/mini';
import { MAX_COMMAND_ZONE_CARDS } from '../domain/command-zone.ts';
import type { FormatName } from '../schemas/formats.ts';
import { cardKey, isBasicLand } from './card-key.ts';
import {
  type CatalogueArchetype,
  CatalogueArchetypeSchema,
  MAX_CATALOGUE_ARCHETYPES_PER_FORMAT,
  type MetagameCatalogue,
} from './catalogue.ts';
import { normalizeFormatName } from './format-detection.ts';

/**
 * The game client's own public metagame (ADR-0026) as catalogue archetypes: the same archetype
 * names and card lists the player sees on endstep.cc, so an opponent is matched against what is
 * actually played there. Pure: the background does the I/O (endstep-metagame-sync.ts). Responses are
 * untrusted: loose schemas read only the fields below, everything else is ignored.
 */

/** Archetypes kept per format, by share (the long tail is well under 1 % each). */
export const LIVE_ARCHETYPES_PER_FORMAT = 40;
/** Cards kept per archetype signature, by play rate. */
export const LIVE_SIGNATURE_SIZE = 30;
/** A card played by fewer of an archetype's lists says little about it. */
export const LIVE_MIN_PLAY_RATE = 0.2;
/** Fewer signature cards than this: the archetype cannot be recognised (withheld or tiny list). */
export const LIVE_MIN_SIGNATURE = 3;
/** Fewer archetypes than this in a format: the format keeps the catalogue's own list. */
export const LIVE_MIN_ARCHETYPES = 3;

const Num = z.number().check(z.gte(0));

export const LiveFormatsSchema = z.looseObject({
  formats: z.array(
    z.looseObject({
      formatId: z.string().check(z.minLength(1), z.maxLength(40)),
      derivationVersion: z.optional(z.nullable(z.number())),
      registrations: z.optional(z.nullable(Num)),
    }),
  ),
});

/** Item schemas: each item is checked on its own, so one odd entry never costs the whole list. */
const LiveArchetypeItemSchema = z.looseObject({
  slug: z.string().check(z.minLength(1), z.maxLength(120)),
  name: z.string().check(z.minLength(1), z.maxLength(120)),
  share: z.optional(z.nullable(z.looseObject({ rate: z.optional(z.nullable(Num)) }))),
  /** The cards the client names the deck by: in a Commander format, its commander(s). */
  keyCards: z.optional(z.nullable(z.array(z.unknown()))),
});
const LiveCardItemSchema = z.looseObject({
  name: z.string().check(z.minLength(1), z.maxLength(200)),
  playRate: z.optional(z.nullable(z.looseObject({ rate: z.optional(z.nullable(Num)) }))),
});
const itemsOf = (raw: unknown, key: 'decks' | 'cards'): unknown[] => {
  const outer = z.looseObject({ [key]: z.looseObject({ items: z.array(z.unknown()) }) }).safeParse(raw);
  return outer.success ? ((outer.data[key] as { items: unknown[] }).items ?? []).slice(0, 200) : [];
};
const valid = <T>(schema: z.ZodMiniType<T>, items: unknown[]): T[] =>
  items.flatMap((item) => {
    const parsed = schema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });

/** A format of the client's metagame that maps onto one of ours. */
export interface LiveFormat {
  /** The client's id, as its API spells it ("Pauper", "duel-commander"). */
  readonly formatId: string;
  readonly format: FormatName;
  /** Changes whenever the client rebuilds the format's data; null when not sent. */
  readonly derivationVersion: number | null;
  readonly registrations: number;
}

/**
 * Formats with data, ours only, most played first. Duel Commander is our `commander` (the only
 * Commander metagame the client publishes); a format we do not name (Canadian Highlander) is skipped.
 */
export const liveFormats = (raw: unknown): LiveFormat[] => {
  const parsed = LiveFormatsSchema.safeParse(raw);
  if (!parsed.success) return [];
  const seen = new Set<FormatName>();
  return parsed.data.formats
    .map((f) => ({
      formatId: f.formatId,
      format: normalizeFormatName(f.formatId),
      derivationVersion: typeof f.derivationVersion === 'number' ? f.derivationVersion : null,
      registrations: f.registrations ?? 0,
    }))
    .filter((f): f is LiveFormat => f.format !== null && f.format !== 'other' && f.registrations > 0)
    .sort((a, b) => b.registrations - a.registrations)
    .filter((f) => !seen.has(f.format) && Boolean(seen.add(f.format)));
};

export interface LiveArchetypeRef {
  readonly slug: string;
  readonly name: string;
  /** Share of the format's registrations in [0, 1]. */
  readonly share: number;
  /** The cards the client names the deck by (valid names only); absent or empty = none. */
  readonly keyCards?: readonly string[];
}

const MAX_KEY_CARDS = 4;
const keyCardsOf = (raw: readonly unknown[] | null | undefined): string[] =>
  (raw ?? [])
    .flatMap((c) => (typeof c === 'string' && c.trim().length > 0 && c.length <= 200 ? [c.trim()] : []))
    .slice(0, MAX_KEY_CARDS);

/** The format's archetypes by share, the first `LIVE_ARCHETYPES_PER_FORMAT`. */
export const liveArchetypes = (raw: unknown): LiveArchetypeRef[] => {
  return valid(LiveArchetypeItemSchema, itemsOf(raw, 'decks'))
    .map((a) => ({
      slug: a.slug,
      name: a.name.trim(),
      share: Math.min(1, a.share?.rate ?? 0),
      keyCards: keyCardsOf(a.keyCards),
    }))
    .filter((a) => a.name.length > 0)
    .sort((a, b) => b.share - a.share)
    .slice(0, LIVE_ARCHETYPES_PER_FORMAT);
};

/** An archetype's signature: its most played non-basic cards, weight = play rate (3 decimals). */
export const liveSignature = (raw: unknown): CatalogueArchetype['signature'] => {
  const names = new Set<string>();
  return valid(LiveCardItemSchema, itemsOf(raw, 'cards'))
    .map((c) => ({
      name: c.name.trim(),
      weight: Math.round(Math.min(1, c.playRate?.rate ?? 0) * 1000) / 1000,
    }))
    .filter(
      (c) =>
        c.name.length > 0 &&
        c.weight >= LIVE_MIN_PLAY_RATE &&
        !isBasicLand(c.name) &&
        !names.has(c.name.toLowerCase()) &&
        Boolean(names.add(c.name.toLowerCase())),
    )
    .sort((a, b) => b.weight - a.weight)
    .slice(0, LIVE_SIGNATURE_SIZE);
};

const kebab = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * Stable archetype id `${format}-${name}` — the same scheme as the curated catalogue, so a matchup
 * the player already recorded (guide, learnt swaps) keeps its id when the client names the archetype
 * the same way. A second archetype with the same name gets the client's slug suffix.
 */
const archetypeId = (format: FormatName, ref: LiveArchetypeRef, taken: Set<string>): string | null => {
  const base = `${format}-${kebab(ref.name)}`.slice(0, 80).replace(/-+$/, '');
  const suffix = kebab(ref.slug).split('-').pop() ?? '';
  for (const id of [base, `${base.slice(0, 70)}-${suffix}`.replace(/-+$/, '')]) {
    if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) && !taken.has(id)) {
      taken.add(id);
      return id;
    }
  }
  return null;
};

/** Formats whose decks are named by their commander(s) (ADR-0046). */
export const COMMANDER_FORMATS: ReadonlySet<FormatName> = new Set<FormatName>(['commander', 'brawl']);

/**
 * The commander(s) of a deck of a Commander format: its key cards when there are one or two of them
 * (a partner pair, a commander and its background); otherwise none — never a guess.
 */
export const liveCommanders = (format: FormatName, ref: Pick<LiveArchetypeRef, 'keyCards'>): string[] => {
  const cards = ref.keyCards ?? [];
  return COMMANDER_FORMATS.has(format) &&
    cards.length > 0 &&
    cards.length <= MAX_COMMAND_ZONE_CARDS &&
    !cards.some(isBasicLand)
    ? [...cards]
    : [];
};

/**
 * One format's archetypes in catalogue shape (validated); unusable ones are left out. In a Commander
 * format the client's card list leaves the command zone out (the 99 only): the commander(s) are put
 * first in the signature, at full weight, and kept as the archetype's `commanders` (ADR-0046).
 */
export const toCatalogueArchetypes = (
  format: FormatName,
  archetypes: ReadonlyArray<LiveArchetypeRef & { readonly signature: CatalogueArchetype['signature'] }>,
): CatalogueArchetype[] => {
  const taken = new Set<string>();
  const out: CatalogueArchetype[] = [];
  for (const a of archetypes) {
    const commanders = liveCommanders(format, a);
    const keys = new Set(commanders.map(cardKey));
    const signature = [
      ...commanders.map((name) => ({ name, weight: 1 })),
      ...a.signature.filter((c) => !keys.has(cardKey(c.name))),
    ].slice(0, LIVE_SIGNATURE_SIZE + commanders.length);
    if (signature.length < LIVE_MIN_SIGNATURE) continue;
    const id = archetypeId(format, a, taken);
    if (id === null) continue;
    const parsed = CatalogueArchetypeSchema.safeParse({
      id,
      name: a.name.slice(0, 80),
      ...(a.share > 0 ? { share: a.share } : {}),
      signature,
      ...(commanders.length > 0 ? { commanders } : {}),
    });
    if (parsed.success) out.push(parsed.data);
    if (out.length === MAX_CATALOGUE_ARCHETYPES_PER_FORMAT) break;
  }
  return out;
};

/**
 * The catalogue in use with the client's live archetypes in place of a format's list, for every
 * format with at least `LIVE_MIN_ARCHETYPES` of them; the other formats, and the legality table,
 * stay the catalogue's (bundled or published). Archetype ids stay unique across formats (prefixed).
 */
export const withLiveFormats = (
  catalogue: MetagameCatalogue,
  live: Readonly<Partial<Record<FormatName, readonly CatalogueArchetype[]>>>,
  source = 'endstep.cc public metagame',
): MetagameCatalogue => {
  const replaced = (Object.entries(live) as Array<[FormatName, readonly CatalogueArchetype[]]>).filter(
    ([, list]) => list.length >= LIVE_MIN_ARCHETYPES,
  );
  if (replaced.length === 0) return catalogue;
  const formats = { ...catalogue.formats };
  for (const [format, list] of replaced) formats[format] = [...list];
  const ids = new Set<string>();
  for (const [format, list] of Object.entries(formats) as Array<[FormatName, CatalogueArchetype[]]>)
    formats[format] = list.filter((a) => !ids.has(a.id) && Boolean(ids.add(a.id)));
  return {
    ...catalogue,
    source: `${catalogue.source} + ${source}`.slice(0, 200),
    formats,
  };
};
