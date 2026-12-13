import { z } from 'zod';
import { CardNameSchema, FormatSchema } from './card.ts';

export const ArchetypeSchema = z.strictObject({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(80),
  format: FormatSchema,
  /** Cards that identify the archetype; weight ∈ (0, 1] expresses how characteristic a card is. */
  signature: z
    .array(z.strictObject({ name: CardNameSchema, weight: z.number().gt(0).max(1) }))
    .min(1)
    .max(60),
});
export type Archetype = z.infer<typeof ArchetypeSchema>;
