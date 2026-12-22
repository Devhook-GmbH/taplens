import { storage } from 'wxt/utils/storage';

/** The history import the player started (ADR-0063): progress only, background only. */
export const historyImportItem = storage.defineItem<unknown>('local:history.import.v1', { fallback: null });
/** What is left of matches the player deleted, so an import never brings them back (ADR-0063). */
export const historyTombstonesItem = storage.defineItem<unknown>('local:history.deleted.v1', {
  fallback: [],
});
