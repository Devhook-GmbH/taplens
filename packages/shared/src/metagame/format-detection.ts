import type { FormatName } from '../schemas/formats.ts';
import { cardKey, isBasicLand } from './card-key.ts';
import { isLegalIn, type LegalityFormat } from './legality.ts';

/**
 * Format of a match, deterministic and explainable (ADR-0019), in this order:
 *  1. the game client says it (protocol payload, normalised below);
 *  2. the deck the player plays says it (the client's own deck, or the saved deck it matched);
 *  3. the deck size says it (≥ 98 cards: Commander, or Brawl when archetype evidence says so;
 *     ≤ 45: limited);
 *  4. card legality: the formats in which every card seen is legal, using the catalogue's legality
 *     table (unknown cards are ignored); archetype evidence breaks ties; then, when at least
 *     PAUPER_MIN_COMMONS known cards are all Pauper-legal (printed at common), Pauper: an eternal
 *     deck showing nothing but commons is a Pauper deck. Otherwise the narrowest candidate;
 *  5. otherwise 'other'. The player can always correct it (dashboard).
 * Dependency-free (no Zod): it also runs in the in-game bundle.
 */
export type FormatSource = 'protocol' | 'deck-size' | 'legality' | 'archetype' | 'deck' | 'user';

export interface FormatDetection {
  readonly format: FormatName;
  /** null when nothing was detected (format 'other'). */
  readonly source: FormatSource | null;
  /** Formats still consistent with the evidence (legality step), narrowest first. */
  readonly candidates: readonly FormatName[];
}

/**
 * Games the client names that TapLens has no format for (ADR-0061): kept as 'other', so neither the
 * deck size (100 cards is not Commander here) nor card legality ever names them. Our `commander` is
 * Duel Commander, the only Commander metagame the client publishes; multiplayer Commander (EDH,
 * cEDH), Pauper Commander (PDH), Oathbreaker and Canadian Highlander are other games, with other
 * metagames.
 */
const UNSUPPORTED =
  /^(?:edh|cedh|multiplayer commander|commander multiplayer|pdh|pauper commander|pauper edh|oathbreaker|(?:canadian )?highlander)$/;

const ALIASES: ReadonlyArray<readonly [RegExp, FormatName]> = [
  [UNSUPPORTED, 'other'],
  [/^(?:historic |standard |arena )?brawl$/, 'brawl'],
  [/^(?:duel ?)?commander$/, 'commander'],
  [/^pauper$/, 'pauper'],
  [/^standard$/, 'standard'],
  [/^pioneer$/, 'pioneer'],
  [/^modern$/, 'modern'],
  [/^legacy$/, 'legacy'],
  [/^vintage$/, 'vintage'],
  [/^historic$/, 'historic'],
  [/^timeless$/, 'timeless'],
  [/^alchemy$/, 'alchemy'],
  [/^premodern$/, 'premodern'],
  [/^penny(?: dreadful)?$/, 'penny'],
  [/^(?:limited|draft|sealed|booster ?draft|cube)$/, 'limited'],
];

/**
 * Maps a format label from the game client ("Standard", "HISTORIC_BRAWL", "pauper"…) to ours, or
 * null. 'other' = a game the client names that we do not support (UNSUPPORTED): that is an answer,
 * unlike null. Only these enum values can ever come out: free text from the page never crosses the
 * bridge.
 */
export const normalizeFormatName = (raw: unknown): FormatName | null => {
  if (typeof raw !== 'string' || raw.length > 40) return null;
  const label = raw.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  for (const [pattern, format] of ALIASES) if (pattern.test(label)) return format;
  return null;
};

/** Deck size (library + cards outside it at the first full state of a game) → format family. */
export const formatFromDeckSize = (size: number | null | undefined): FormatName | null => {
  if (size === null || size === undefined || !Number.isInteger(size) || size <= 0) return null;
  if (size >= 98) return 'commander';
  if (size <= 45) return 'limited';
  return null;
};

/**
 * Constructed formats tried by the legality step, in this order: the first one in which every known
 * card is legal wins (archetype evidence can pick another candidate). Paper/MTGO formats come first,
 * narrowest pool to widest, so adding the Arena formats and Penny Dreadful never changed a detection:
 * they win only when no earlier format allows every card (Alchemy rebalanced cards, Arena-only
 * cards) or when archetype evidence points to them. Singleton formats (Commander, Brawl) are found
 * by the deck size, never by legality.
 */
export const FORMAT_PRECEDENCE: readonly LegalityFormat[] = [
  'standard',
  'pioneer',
  'modern',
  'pauper',
  'premodern',
  'legacy',
  'vintage',
  'alchemy',
  'historic',
  'timeless',
  'penny',
];

/** Known cards, all Pauper-legal, from which Pauper wins over the wider formats they are legal in. */
export const PAUPER_MIN_COMMONS = 4;

export interface FormatEvidence {
  /** Raw format label from the protocol, if the client sent one. */
  readonly protocolFormat?: string | null;
  /** Format of the deck the player plays (client deck or matched saved deck); 'other' = unknown. */
  readonly deckFormat?: FormatName | null;
  readonly deckSize?: number | null;
  /** Card names seen in the match (own and opponent's). */
  readonly cards: readonly string[];
  /** Legality bitmask by card name (catalogue). */
  readonly legality: Readonly<Record<string, number>>;
  /** Best archetype guess per candidate format, to break ties (optional). */
  readonly archetypeFormat?: (candidates: readonly FormatName[]) => FormatName | null;
}

/** Card name → bitmask lookup that tolerates spelling differences (see cardKey). */
export const legalityIndex = (legality: Readonly<Record<string, number>>): ReadonlyMap<string, number> =>
  new Map(Object.entries(legality).map(([name, mask]) => [cardKey(name), mask]));

const indexCache = new WeakMap<object, ReadonlyMap<string, number>>();
const cachedIndex = (legality: Readonly<Record<string, number>>) => {
  let index = indexCache.get(legality);
  if (!index) {
    index = legalityIndex(legality);
    indexCache.set(legality, index);
  }
  return index;
};

const knownMasks = (cards: readonly string[], legality: Readonly<Record<string, number>>): number[] => {
  const index = cachedIndex(legality);
  return [...new Set(cards.filter((c) => !isBasicLand(c)).map(cardKey))]
    .map((key) => index.get(key))
    .filter((mask): mask is number => mask !== undefined);
};

/** Formats in which every known card is legal, narrowest first (empty: no known card). */
export const legalCandidates = (
  cards: readonly string[],
  legality: Readonly<Record<string, number>>,
): FormatName[] => {
  const masks = knownMasks(cards, legality);
  if (masks.length === 0) return [];
  return FORMAT_PRECEDENCE.filter((format) => masks.every((mask) => isLegalIn(mask, format)));
};

/** 100-card singleton formats, told apart only by archetype evidence (Commander by default). */
const SINGLETON_FAMILY: readonly FormatName[] = ['commander', 'brawl'];

export const detectFormat = (evidence: FormatEvidence): FormatDetection => {
  const fromProtocol = normalizeFormatName(evidence.protocolFormat);
  if (fromProtocol) return { format: fromProtocol, source: 'protocol', candidates: [fromProtocol] };
  const fromDeck = evidence.deckFormat;
  if (fromDeck && fromDeck !== 'other') return { format: fromDeck, source: 'deck', candidates: [fromDeck] };
  const fromSize = formatFromDeckSize(evidence.deckSize);
  if (fromSize === 'commander') {
    const guess = evidence.archetypeFormat?.(SINGLETON_FAMILY) ?? null;
    const format = guess === 'brawl' ? 'brawl' : 'commander';
    return { format, source: guess === 'brawl' ? 'archetype' : 'deck-size', candidates: SINGLETON_FAMILY };
  }
  if (fromSize) return { format: fromSize, source: 'deck-size', candidates: [fromSize] };
  const candidates = legalCandidates(evidence.cards, evidence.legality);
  const [narrowest] = candidates;
  if (narrowest === undefined) return { format: 'other', source: null, candidates: [] };
  if (candidates.length > 1 && evidence.archetypeFormat) {
    const guess = evidence.archetypeFormat(candidates);
    if (guess && candidates.includes(guess)) return { format: guess, source: 'archetype', candidates };
  }
  if (
    candidates.includes('pauper') &&
    knownMasks(evidence.cards, evidence.legality).length >= PAUPER_MIN_COMMONS
  )
    return { format: 'pauper', source: 'legality', candidates };
  return { format: narrowest, source: 'legality', candidates };
};
