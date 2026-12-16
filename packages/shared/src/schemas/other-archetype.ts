/**
 * The opponent archetype the player picks for an off-meta or unlisted deck after a match (ADR-0033).
 * Catalogue ids are `<format>-<slug>`, so it never collides with one. A match filed under it counts
 * in no known archetype's stats or sideboard memory, and sends no telemetry. Dependency-free: the
 * overlay imports it alone (`@taplens/shared/other-archetype`).
 */
export const OTHER_ARCHETYPE_ID = 'other';

export const isOtherArchetype = (id: string | undefined): boolean => id === OTHER_ARCHETYPE_ID;
