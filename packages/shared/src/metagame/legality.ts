import type { FormatName } from '../schemas/formats.ts';

/**
 * Card legality as a bitmask (one bit per constructed format), so the catalogue carries legality
 * for hundreds of cards in a few kilobytes. Bits are part of the catalogue contract: append only.
 * Keys are Scryfall's `legalities` keys (`brawl` = Arena Brawl, `penny` = Penny Dreadful).
 * Readers ignore bits they do not know (catalogue.ts), so appending a bit never breaks a released
 * extension.
 */
export const LEGALITY_BITS = {
  standard: 1,
  pioneer: 2,
  modern: 4,
  legacy: 8,
  vintage: 16,
  pauper: 32,
  commander: 64,
  premodern: 128,
  brawl: 256,
  historic: 512,
  timeless: 1024,
  alchemy: 2048,
  penny: 4096,
} as const satisfies Partial<Record<FormatName, number>>;

export type LegalityFormat = keyof typeof LEGALITY_BITS;
export const LEGALITY_FORMATS = Object.keys(LEGALITY_BITS) as LegalityFormat[];
export const LEGALITY_MAX = Object.values(LEGALITY_BITS).reduce((all, bit) => all | bit, 0);

export const encodeLegality = (formats: Iterable<LegalityFormat>): number => {
  let mask = 0;
  for (const format of formats) mask |= LEGALITY_BITS[format];
  return mask;
};

export const isLegalIn = (mask: number, format: LegalityFormat): boolean =>
  (mask & LEGALITY_BITS[format]) !== 0;
