import * as z from 'zod/mini';
import { CardNameSchema, FormatSchema } from './card.ts';

export const ArchetypeSchema = z.strictObject({
  id: z.string().check(z.minLength(1), z.maxLength(80)),
  name: z.string().check(z.minLength(1), z.maxLength(80)),
  format: FormatSchema,
  /** Cards that identify the archetype; weight ∈ (0, 1] expresses how characteristic a card is. */
  signature: z
    .array(z.strictObject({ name: CardNameSchema, weight: z.number().check(z.gt(0), z.lte(1)) }))
    .check(z.minLength(1), z.maxLength(60)),
});
export type Archetype = z.infer<typeof ArchetypeSchema>;
