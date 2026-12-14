import { type Archetype, catalogueArchetypes, MetagameCatalogueSchema } from '@taplens/shared';
import { useEffect, useState } from 'react';

/**
 * Archetypes of the catalogue in use (ADR-0019) for extension pages, loaded once from the background.
 * Empty until it arrives, and when it cannot be read (validated: never trusts the message blindly).
 */
export const useCatalogueArchetypes = (load: () => Promise<unknown>): readonly Archetype[] => {
  const [archetypes, setArchetypes] = useState<readonly Archetype[]>([]);
  useEffect(() => {
    let live = true;
    Promise.resolve()
      .then(load)
      .then((raw) => {
        const parsed = MetagameCatalogueSchema.safeParse(raw);
        if (live && parsed.success) setArchetypes(catalogueArchetypes(parsed.data));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [load]);
  return archetypes;
};
