import { storage } from 'wxt/utils/storage';

/**
 * Sideboarding confirmed in matches still in progress (ADR-0037): the dashboard shows it before the
 * match is saved. Session storage: on this device, gone when the browser closes; the saved match
 * keeps it for good. Background only: content scripts may not touch session storage (Chrome throws
 * "Access to storage is not allowed from this context"), so this item lives apart from settings.ts.
 */
export const liveSideboardSwaps = storage.defineItem<unknown>('session:sideboard.live.v1', {
  fallback: null,
});
