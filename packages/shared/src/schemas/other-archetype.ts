/**
 * The opponent archetype the player picks for an off-meta or unlisted deck after a match (ADR-0033).
 * Catalogue ids are `<format>-<slug>`, so it never collides with one. A match filed under it counts
 * in no known archetype's stats or sideboard memory, and sends no telemetry. Dependency-free: the
 * overlay imports it alone (`@taplens/shared/other-archetype`).
 */
export const OTHER_ARCHETYPE_ID = 'other';

export const isOtherArchetype = (id: string | undefined): boolean => id === OTHER_ARCHETYPE_ID;

/**
 * A deck name the player typed for an unlisted archetype (ADR-0045), kept on their device only:
 * `custom:<format>:<random>`. The ':' never appears in a catalogue id (`^[a-z0-9-]+$`), and the id
 * carries none of the text the player typed: the name lives next to it in local storage. Unlike
 * "Other", it has its own stats, guides and learnt swaps — but it is never sent as telemetry.
 */
export const CUSTOM_ARCHETYPE_PREFIX = 'custom:';
/** Longest custom deck name (a partner pair by first names fits; archetype fields allow 80). */
export const MAX_CUSTOM_ARCHETYPE_NAME = 60;

export const isCustomArchetype = (id: string | undefined): boolean =>
  id?.startsWith(CUSTOM_ARCHETYPE_PREFIX) === true;

/** Archetypes that exist on this device only ("Other", custom names): never part of telemetry. */
export const isLocalArchetype = (id: string | undefined): boolean =>
  isOtherArchetype(id) || isCustomArchetype(id);

/** The format a custom id was created in, or undefined (not a custom id). */
export const customArchetypeFormat = (id: string): string | undefined =>
  isCustomArchetype(id) ? id.split(':')[1] || undefined : undefined;

/**
 * A typed name as stored: Unicode-normalised, control and invisible characters removed, spaces
 * collapsed, at most MAX_CUSTOM_ARCHETYPE_NAME characters. Empty = not a name.
 */
export const normalizeCustomName = (input: string): string =>
  [
    ...input
      .normalize('NFKC')
      .replace(/[\p{C}]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  ]
    .slice(0, MAX_CUSTOM_ARCHETYPE_NAME)
    .join('')
    .trim();

/** A short name for a commander pair, as the client names one ("Kraum / Yoshimaru"); one keeps its full name. */
export const commanderDeckName = (commanders: readonly string[]): string =>
  normalizeCustomName(
    commanders.length > 1
      ? commanders.map((c) => c.split(',')[0]?.trim() ?? c).join(' / ')
      : (commanders[0] ?? ''),
  );
