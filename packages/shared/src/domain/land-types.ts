import { cardKey, isBasicLand } from '../metagame/card-key.ts';

/** Card names whose land type is kept at most (the player's own cards, all decks). */
export const MAX_LAND_TYPES = 3000;
const MAX_NAME = 200;

/**
 * Which of the player's OWN cards are lands (ADR-0062), learnt in play from the types the game
 * client gives each card it shows the player: name → land. Local only, never sent anywhere. A card
 * ever seen as a land stays one (a modal double-faced card played as its land face). Basic lands
 * need no learning.
 */
export type LandTypes = Readonly<Record<string, boolean>>;

/** The stored map, re-validated on every read: valid names and booleans only, bounded. */
export const parseLandTypes = (raw: unknown): Record<string, boolean> => {
  const out: Record<string, boolean> = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  let n = 0;
  for (const [name, land] of Object.entries(raw)) {
    if (n >= MAX_LAND_TYPES) break;
    if (typeof land !== 'boolean' || name.trim().length === 0 || name.length > MAX_NAME) continue;
    out[name] = land;
    n++;
  }
  return out;
};

/** `current` with what was learnt: new names added (within the bound), a land never turned back. */
export const mergeLandTypes = (
  current: LandTypes,
  learnt: ReadonlyArray<readonly [string, boolean]>,
): Record<string, boolean> => {
  const out = { ...current };
  let size = Object.keys(out).length;
  for (const [name, land] of learnt) {
    if (typeof land !== 'boolean' || name.trim().length === 0 || name.length > MAX_NAME) continue;
    if (out[name] === undefined) {
      if (size >= MAX_LAND_TYPES) continue;
      size++;
    } else if (out[name]) continue;
    out[name] = land;
  }
  return out;
};

/** Is this card a land? undefined = not known yet. Basic lands always are; spelling is folded. */
export const landLookup = (types: LandTypes): ((name: string) => boolean | undefined) => {
  const byKey = new Map<string, boolean>();
  for (const [name, land] of Object.entries(types)) {
    const key = cardKey(name);
    byKey.set(key, (byKey.get(key) ?? false) || land);
  }
  return (name) => (isBasicLand(name) ? true : byKey.get(cardKey(name)));
};
