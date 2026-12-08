import { z } from 'zod';

/** A Magic card is identified by its canonical English name (Oracle name). */
export const CardNameSchema = z.string().trim().min(1).max(200);
export type CardName = z.infer<typeof CardNameSchema>;

export const CardEntrySchema = z.strictObject({
  name: CardNameSchema,
  count: z.number().int().min(1).max(250),
});
export type CardEntry = z.infer<typeof CardEntrySchema>;

export const FormatSchema = z.enum([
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
]);
export type Format = z.infer<typeof FormatSchema>;
