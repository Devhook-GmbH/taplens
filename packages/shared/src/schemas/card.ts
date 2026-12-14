import * as z from 'zod/mini';
import { FORMATS } from './formats.ts';

/** A Magic card is identified by its canonical English name (Oracle name). */
export const CardNameSchema = z.string().check(z.trim(), z.minLength(1), z.maxLength(200));
export type CardName = z.infer<typeof CardNameSchema>;

export const CardEntrySchema = z.strictObject({
  name: CardNameSchema,
  count: z.number().check(z.int(), z.gte(1), z.lte(250)),
});
export type CardEntry = z.infer<typeof CardEntrySchema>;

export const FormatSchema = z.enum(FORMATS);
export type Format = z.infer<typeof FormatSchema>;
