import { storage } from 'wxt/utils/storage';

/**
 * Which of the player's own cards are lands, learnt in play (ADR-0062, land-types.ts): name → land.
 * Local only; background only (validated on every read and write there).
 */
export const landTypesItem = storage.defineItem<unknown>('local:cards.land-types.v1', { fallback: {} });
