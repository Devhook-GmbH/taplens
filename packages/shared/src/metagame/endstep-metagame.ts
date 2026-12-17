import * as z from 'zod/mini';
import { MAX_COMMAND_ZONE_CARDS } from '../domain/command-zone.ts';
import type { FormatName } from '../schemas/formats.ts';
import { cardKey, isBasicLand } from './card-key.ts';
import {
  type CatalogueArchetype,
  CatalogueArchetypeSchema,
  MAX_CATALOGUE_ARCHETYPES_PER_FORMAT,
  MAX_SIGNATURE_CARDS,
  type MetagameCatalogue,
} from './catalogue.ts';
import { normalizeFormatName } from './format-detection.ts';

/**
 * The game client's own public metagame (ADR-0026) as catalogue archetypes: the same archetype
 * names and card lists the player sees on endstep.cc, so an opponent is matched against what is
 * actually played there. Pure: the background does the I/O (endstep-metagame-sync.ts). Responses are
 * untrusted: loose schemas read only the fields below, everything else is ignored.
 */

/**
 * Archetypes kept per format with their card lists, by share: 86–92 % of a 60-card format's last 30
 * days on the client (measured 2026-12-17; the long tail is well under 0.3 % each).
 */
export const LIVE_ARCHETYPES_PER_FORMAT = 40;
/**
 * Every deck the client lists for a format is kept (ADR-0048, ADR-0051): past the first
 * `LIVE_ARCHETYPES_PER_FORMAT`, by its commander(s) in a Commander format, else by its key cards, so
 * every deck of the last 30 days can be named and picked; one list page per 50 decks.
 */
export const LIVE_LISTED_ARCHETYPES = 500;
/**
 * Weight of a commander-only signature: next to nothing, so such a deck is never guessed from cards
 * (a commander is also a playable card elsewhere); once the opponent's commander is seen it is the
 * only candidate anyway (classifier, ADR-0046).
 */
export const COMMANDER_ONLY_WEIGHT = 0.001;
/**
 * Weight of a key-card-only signature (a deck past the first 40 of a 60-card format): the cards the
 * client names the deck by. Measured on Premodern 2026-12-17: it names Mono-Black Pox from Charcoal
 * Diamond + Pox (96 %) and leaves every board of the main decks as it was (ADR-0051).
 */
export const LIVE_KEY_CARD_WEIGHT = 0.3;
/** Cards kept per archetype signature, by play rate (basic lands come on top, see liveSignature). */
export const LIVE_SIGNATURE_SIZE = 30;
/**
 * A basic land is weak evidence (colours): its play rate counts this much. Enough to rank a format's
 * decks from the opponent's first land (ADR-0048), never enough to outweigh one real card.
 */
export const LIVE_BASIC_WEIGHT = 0.25;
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

/** Archetypes on one page of the format's list (to know whether another page follows). */
export const livePageSize = (raw: unknown): number => itemsOf(raw, 'decks').length;

/**
 * The format's archetypes by share, the first `limit`, from one page of the client's list or several
 * (a slug listed twice across pages counts once).
 */
export const liveArchetypes = (
  raw: unknown,
  limit: number = LIVE_ARCHETYPES_PER_FORMAT,
): LiveArchetypeRef[] => {
  const slugs = new Set<string>();
  const pages = Array.isArray(raw) ? raw : [raw];
  return valid(
    LiveArchetypeItemSchema,
    pages.flatMap((page) => itemsOf(page, 'decks')),
  )
    .filter((a) => !slugs.has(a.slug) && Boolean(slugs.add(a.slug)))
    .map((a) => ({
      slug: a.slug,
      name: a.name.trim(),
      share: Math.min(1, a.share?.rate ?? 0),
      keyCards: keyCardsOf(a.keyCards),
    }))
    .filter((a) => a.name.length > 0)
    .sort((a, b) => b.share - a.share)
    .slice(0, Math.max(0, limit));
};

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * An archetype's signature: its `LIVE_SIGNATURE_SIZE` most played non-basic cards, weight = play rate
 * (3 decimals), then the basic lands it plays, at `LIVE_BASIC_WEIGHT` of their play rate (colours:
 * the opponent's first land already ranks the format's decks, ADR-0048).
 */
export const liveSignature = (raw: unknown): CatalogueArchetype['signature'] => {
  const names = new Set<string>();
  const cards = valid(LiveCardItemSchema, itemsOf(raw, 'cards'))
    .map((c) => ({ name: c.name.trim(), weight: round3(Math.min(1, c.playRate?.rate ?? 0)) }))
    .filter(
      (c) =>
        c.name.length > 0 &&
        c.weight >= LIVE_MIN_PLAY_RATE &&
        !names.has(c.name.toLowerCase()) &&
        Boolean(names.add(c.name.toLowerCase())),
    )
    .sort((a, b) => b.weight - a.weight);
  return [
    ...cards.filter((c) => !isBasicLand(c.name)).slice(0, LIVE_SIGNATURE_SIZE),
    ...cards
      .filter((c) => isBasicLand(c.name))
      .map((c) => ({ name: c.name, weight: Math.max(0.001, round3(c.weight * LIVE_BASIC_WEIGHT)) })),
  ];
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
 * first in the signature, at full weight, and kept as the archetype's `commanders` (ADR-0046). A
 * deck without a usable card list (past the ones read in full, or withheld) is kept by its
 * commander(s) at `COMMANDER_ONLY_WEIGHT`, else its key cards at `LIVE_KEY_CARD_WEIGHT` (ADR-0048,
 * ADR-0051).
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
    const rest = a.signature.filter((c) => !keys.has(cardKey(c.name)));
    const usable = rest.filter((c) => !isBasicLand(c.name)).length >= LIVE_MIN_SIGNATURE;
    const named = commanders.length > 0 ? commanders : (a.keyCards ?? []).filter((c) => !isBasicLand(c));
    if (!usable && named.length === 0) continue;
    const signature = usable
      ? [...commanders.map((name) => ({ name, weight: 1 })), ...rest].slice(0, MAX_SIGNATURE_CARDS)
      : named.map((name) => ({
          name,
          weight: commanders.length > 0 ? COMMANDER_ONLY_WEIGHT : LIVE_KEY_CARD_WEIGHT,
        }));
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
