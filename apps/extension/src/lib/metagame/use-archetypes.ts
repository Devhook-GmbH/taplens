import { type Archetype, catalogueArchetypes, MetagameCatalogueSchema } from '@taplens/shared';
import { isFormat } from '@taplens/shared/formats';
import { isCustomArchetype } from '@taplens/shared/other-archetype';
import { useEffect, useState } from 'react';

/**
 * The player's own deck names (ADR-0045) as archetypes without a signature (never estimated). The
 * background validates the list on read; this only keeps well-formed entries, without Zod (pages'
 * bundle budget).
 */
export const customArchetypesOf = (raw: unknown): Archetype[] =>
  (Array.isArray(raw) ? raw : []).flatMap((a: { id?: unknown; name?: unknown; format?: unknown } | null) =>
    typeof a?.id === 'string' && isCustomArchetype(a.id) && typeof a.name === 'string' && isFormat(a.format)
      ? [{ id: a.id, name: a.name.slice(0, 80), format: a.format, signature: [] }]
      : [],
  );

/**
 * Archetypes of the catalogue in use (ADR-0019) for extension pages, loaded once from the background.
 * Empty until it arrives, and when it cannot be read (validated: never trusts the message blindly).
 * With `loadCustom`, the player's own deck names follow, so the matches filed under one are named.
 */
export const useCatalogueArchetypes = (
  load: () => Promise<unknown>,
  loadCustom?: () => Promise<unknown>,
): readonly Archetype[] => {
  const [archetypes, setArchetypes] = useState<readonly Archetype[]>([]);
  useEffect(() => {
    let live = true;
    Promise.resolve()
      .then(() => Promise.all([load(), loadCustom?.().catch(() => []) ?? []]))
      .then(([raw, custom]) => {
        const parsed = MetagameCatalogueSchema.safeParse(raw);
        if (live && parsed.success)
          setArchetypes([...catalogueArchetypes(parsed.data), ...customArchetypesOf(custom)]);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [load, loadCustom]);
  return archetypes;
};
