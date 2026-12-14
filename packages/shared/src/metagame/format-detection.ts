import type { FormatName } from '../schemas/formats.ts';
import { cardKey, isBasicLand } from './card-key.ts';
import { isLegalIn, type LegalityFormat } from './legality.ts';

/**
 * Format of a match, deterministic and explainable (ADR-0019), in this order:
 *  1. the game client says it (protocol payload, normalised below);
 *  2. the deck size says it (≥ 98 cards: Commander/Brawl family; ≤ 45: limited);
 *  3. card legality: the narrowest constructed format in which every card seen is legal, using the
 *     catalogue's legality table (unknown cards are ignored); archetype evidence breaks ties;
 *  4. otherwise 'other'. The player can always correct it (dashboard).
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

const ALIASES: ReadonlyArray<readonly [RegExp, FormatName]> = [
  [/^(?:historic |standard |pauper )?brawl$|^commander|^edh$|^duel ?commander$|^cedh$/, 'commander'],
  [/^(?:pauper|pdh)$/, 'pauper'],
  [/^standard$/, 'standard'],
  [/^pioneer$/, 'pioneer'],
  [/^modern$/, 'modern'],
  [/^legacy$/, 'legacy'],
  [/^vintage$/, 'vintage'],
  [/^premodern$/, 'premodern'],
  [/^(?:limited|draft|sealed|booster ?draft|cube)$/, 'limited'],
];

/**
 * Maps a format label from the game client ("Standard", "HISTORIC_BRAWL", "pauper"…) to ours, or
 * null. Only these enum values can ever come out: free text from the page never crosses the bridge.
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

/** Constructed formats from narrowest to widest card pool; ties resolve in this order. */
export const FORMAT_PRECEDENCE: readonly LegalityFormat[] = [
  'standard',
  'pioneer',
  'modern',
  'pauper',
  'premodern',
  'legacy',
  'vintage',
];

export interface FormatEvidence {
  /** Raw format label from the protocol, if the client sent one. */
  readonly protocolFormat?: string | null;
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

/** Formats in which every known card is legal, narrowest first (empty: no known card). */
export const legalCandidates = (
  cards: readonly string[],
  legality: Readonly<Record<string, number>>,
): FormatName[] => {
  const index = cachedIndex(legality);
  const masks = [...new Set(cards.filter((c) => !isBasicLand(c)).map(cardKey))]
    .map((key) => index.get(key))
    .filter((mask): mask is number => mask !== undefined);
  if (masks.length === 0) return [];
  return FORMAT_PRECEDENCE.filter((format) => masks.every((mask) => isLegalIn(mask, format)));
};

export const detectFormat = (evidence: FormatEvidence): FormatDetection => {
  const fromProtocol = normalizeFormatName(evidence.protocolFormat);
  if (fromProtocol) return { format: fromProtocol, source: 'protocol', candidates: [fromProtocol] };
  const fromSize = formatFromDeckSize(evidence.deckSize);
  if (fromSize) return { format: fromSize, source: 'deck-size', candidates: [fromSize] };
  const candidates = legalCandidates(evidence.cards, evidence.legality);
  const [narrowest] = candidates;
  if (narrowest === undefined) return { format: 'other', source: null, candidates: [] };
  if (candidates.length > 1 && evidence.archetypeFormat) {
    const guess = evidence.archetypeFormat(candidates);
    if (guess && candidates.includes(guess)) return { format: guess, source: 'archetype', candidates };
  }
  return { format: narrowest, source: 'legality', candidates };
};
