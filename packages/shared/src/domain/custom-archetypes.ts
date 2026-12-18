import * as z from 'zod/mini';
import { cardKey } from '../metagame/card-key.ts';
import { FormatSchema } from '../schemas/card.ts';
import type { FormatName } from '../schemas/formats.ts';
import {
  CUSTOM_ARCHETYPE_PREFIX,
  MAX_CUSTOM_ARCHETYPE_NAME,
  normalizeCustomName,
} from '../schemas/other-archetype.ts';

/**
 * Deck names the player typed for opponents the catalogue does not list (ADR-0045). Stored on the
 * device only (extension storage), offered again in that format's pickers, never sent anywhere: the
 * match keeps the id, which carries no text (`custom:<format>:<random>`), and telemetry drops it.
 */
export const MAX_CUSTOM_ARCHETYPES = 200;

export const CustomArchetypeSchema = z.strictObject({
  id: z
    .string()
    .check(z.maxLength(80), z.regex(new RegExp(`^${CUSTOM_ARCHETYPE_PREFIX}[a-z]+:[a-z0-9]{6,32}$`))),
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(MAX_CUSTOM_ARCHETYPE_NAME)),
  format: FormatSchema,
});
export type CustomArchetype = z.infer<typeof CustomArchetypeSchema>;

/** The stored list; an unreadable one is empty, invalid entries are dropped one by one. */
export const parseCustomArchetypes = (raw: unknown): CustomArchetype[] =>
  (Array.isArray(raw) ? raw : []).slice(0, MAX_CUSTOM_ARCHETYPES).flatMap((item) => {
    const parsed = CustomArchetypeSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });

/**
 * Comparison key of a deck name: case, spacing, accents and dash styles aside, so "Jund Lands",
 * "jund  lands" and "Jünd Lands" are one deck (no trivial duplicates in a format).
 */
export const customNameKey = (name: string): string =>
  cardKey(
    normalizeCustomName(name)
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[‐‑–—]/g, '-'),
  );

type Named = { readonly id: string; readonly name: string; readonly format: FormatName };
type CatalogueDeps = { readonly catalogue: ReadonlyArray<Named> };

/** The archetype of `format` that `name` already names (catalogue first), other than `except`. */
const namedIn = (
  list: readonly CustomArchetype[],
  name: string,
  format: FormatName,
  deps: CatalogueDeps,
  except?: string,
): Named | undefined => {
  const key = customNameKey(name);
  const same = (a: Named) => a.id !== except && a.format === format && customNameKey(a.name) === key;
  return deps.catalogue.find(same) ?? list.find(same);
};

export type AddCustomResult =
  | {
      readonly ok: true;
      readonly archetype: { id: string; name: string; format: FormatName };
      readonly list: CustomArchetype[];
    }
  | { readonly ok: false; readonly reason: 'empty' | 'full' };

/**
 * Adds a name for `format`, or finds the archetype it already names: one of the catalogue's (same
 * name, case and accents aside) or a custom one of that format. `list` is unchanged then.
 */
export const addCustomArchetype = (
  list: readonly CustomArchetype[],
  input: { readonly name: string; readonly format: FormatName },
  deps: CatalogueDeps & { readonly randomId: () => string },
): AddCustomResult => {
  const name = normalizeCustomName(input.name);
  if (name.length === 0) return { ok: false, reason: 'empty' };
  const known = namedIn(list, name, input.format, deps);
  if (known)
    return { ok: true, archetype: { id: known.id, name: known.name, format: input.format }, list: [...list] };
  if (list.length >= MAX_CUSTOM_ARCHETYPES) return { ok: false, reason: 'full' };
  const archetype = CustomArchetypeSchema.parse({
    id: `${CUSTOM_ARCHETYPE_PREFIX}${input.format}:${deps.randomId()}`,
    name,
    format: input.format,
  });
  return { ok: true, archetype, list: [...list, archetype] };
};

export type RenameCustomResult =
  | { readonly ok: true; readonly archetype: CustomArchetype; readonly list: CustomArchetype[] }
  | { readonly ok: false; readonly reason: 'empty' | 'missing' | 'taken' };

/**
 * Renames one of the player's names. Its id, and so its matches, guides and learnt swaps, stay. A
 * name another archetype of the same format already has (catalogue or custom) is refused: renaming
 * must not create a duplicate. A change of case or spacing of its own name is allowed.
 */
export const renameCustomArchetype = (
  list: readonly CustomArchetype[],
  input: { readonly id: string; readonly name: string },
  deps: CatalogueDeps,
): RenameCustomResult => {
  const name = normalizeCustomName(input.name);
  if (name.length === 0) return { ok: false, reason: 'empty' };
  const current = list.find((a) => a.id === input.id);
  if (!current) return { ok: false, reason: 'missing' };
  if (namedIn(list, name, current.format, deps, current.id)) return { ok: false, reason: 'taken' };
  const archetype = CustomArchetypeSchema.parse({ ...current, name });
  return { ok: true, archetype, list: list.map((a) => (a.id === current.id ? archetype : a)) };
};

/** The list without the name `id` (unchanged when it has none). */
export const removeCustomArchetype = (list: readonly CustomArchetype[], id: string): CustomArchetype[] =>
  list.filter((a) => a.id !== id);
