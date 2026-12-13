/** Supported formats (dependency-free: shared by Zod schemas and by code that must stay light). */
export const FORMATS = [
  'standard',
  'pioneer',
  'modern',
  'legacy',
  'vintage',
  'pauper',
  'commander',
  'premodern',
  'limited',
  'other',
] as const;
export type FormatName = (typeof FORMATS)[number];
export const isFormat = (value: unknown): value is FormatName =>
  typeof value === 'string' && (FORMATS as readonly string[]).includes(value);
