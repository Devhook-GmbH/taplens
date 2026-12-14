/**
 * Supported formats (dependency-free: shared by Zod schemas and by code that must stay light).
 * Every constructed format with a published metagame (paper, MTGO and Arena), then the two
 * catch-alls. Order = the order of format pickers in the UI. Values are a persisted and telemetry
 * contract: append or insert only, never rename or remove.
 */
export const FORMATS = [
  'standard',
  'pioneer',
  'modern',
  'legacy',
  'vintage',
  'pauper',
  'commander',
  'brawl',
  'historic',
  'timeless',
  'alchemy',
  'premodern',
  'penny',
  'limited',
  'other',
] as const;
export type FormatName = (typeof FORMATS)[number];
export const isFormat = (value: unknown): value is FormatName =>
  typeof value === 'string' && (FORMATS as readonly string[]).includes(value);

/** Display names: format names are proper nouns, the same in every language ('other' is localised). */
export const FORMAT_LABELS: Readonly<Record<FormatName, string>> = {
  standard: 'Standard',
  pioneer: 'Pioneer',
  modern: 'Modern',
  legacy: 'Legacy',
  vintage: 'Vintage',
  pauper: 'Pauper',
  commander: 'Commander',
  brawl: 'Brawl',
  historic: 'Historic',
  timeless: 'Timeless',
  alchemy: 'Alchemy',
  premodern: 'Premodern',
  penny: 'Penny Dreadful',
  limited: 'Limited',
  other: 'Other',
};

/** Display name of a format; unknown values fall back to a capitalised copy of the raw value. */
export const formatDisplayName = (format: string): string =>
  isFormat(format) ? FORMAT_LABELS[format] : format.charAt(0).toUpperCase() + format.slice(1);
