import type { Match, SideboardGuide } from '@taplens/shared';
import { isCustomArchetype, OTHER_ARCHETYPE_ID } from '@taplens/shared/other-archetype';
import { forgetLiveSwapsOf, type LiveSwapStorage } from '../decks/client-deck-service';

/**
 * Before one of the player's deck names is deleted (ADR-0055): its matches are filed under "Other"
 * (never left with an id no name stands for), its sideboard guides are deleted and the sideboarding of
 * matches in progress against it is forgotten. Answers what changed, for the sync's bookkeeping.
 * Anything but a custom id is left alone.
 */
export const releaseCustomArchetype = async (
  id: string,
  deps: {
    matches: { list(): Promise<Match[]>; save(match: Match): Promise<unknown> };
    guides: { listAll(): Promise<SideboardGuide[]>; remove(id: string): Promise<void> };
    live: LiveSwapStorage;
  },
): Promise<{ matches: string[]; guides: string[] }> => {
  if (!isCustomArchetype(id)) return { matches: [], guides: [] };
  const moved = (await deps.matches.list()).filter((m) => m.opponentArchetypeId === id);
  for (const match of moved) await deps.matches.save({ ...match, opponentArchetypeId: OTHER_ARCHETYPE_ID });
  const dropped = (await deps.guides.listAll()).filter((g) => g.opponentArchetypeId === id);
  for (const guide of dropped) await deps.guides.remove(guide.id);
  await forgetLiveSwapsOf(id, deps.live);
  return { matches: moved.map((m) => m.id), guides: dropped.map((g) => g.id) };
};
