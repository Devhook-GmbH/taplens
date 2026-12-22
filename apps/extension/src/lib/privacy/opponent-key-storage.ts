import { storage } from 'wxt/utils/storage';

/**
 * The device key behind opponents' fingerprints (ADR-0063): background only, never synced, exported
 * or sent. Losing it (an uninstall) only means new fingerprints for the same opponents.
 */
export const opponentKeyItem = storage.defineItem<unknown>('local:privacy.opponent-key.v1', {
  fallback: null,
});
