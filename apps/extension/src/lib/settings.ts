import { storage } from 'wxt/utils/storage';

/** User preferences (chrome.storage). Keys are versioned so migrations stay explicit. */
export const overlayCollapsed = storage.defineItem<boolean>('local:overlay.collapsed.v1', {
  fallback: false,
});

/** Anonymous sideboard telemetry is ON by default with explicit, one-click opt-out. */
export const telemetryOptOut = storage.defineItem<boolean>('local:telemetry.optOut.v1', {
  fallback: false,
});
