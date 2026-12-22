import { storage } from 'wxt/utils/storage';

/**
 * The matches in progress of this browser (ADR-0060, match-drafts.ts), by our own match id. Local
 * storage so a match survives a browser crash too; dropped once each match is saved or ended.
 * Background only, like every other write path of the match history.
 */
export const matchDraftsItem = storage.defineItem<Record<string, unknown>>('local:tracking.drafts.v1', {
  fallback: {},
});
