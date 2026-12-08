import { storage } from 'wxt/utils/storage';

/** User preferences (chrome.storage). Keys are versioned so migrations stay explicit. */
export const overlayCollapsed = storage.defineItem<boolean>('local:overlay.collapsed.v1', {
  fallback: false,
});

/** Anonymous sideboard telemetry is ON by default with explicit, one-click opt-out. */
export const telemetryOptOut = storage.defineItem<boolean>('local:telemetry.optOut.v1', {
  fallback: false,
});

/**
 * UI language: "auto" follows the browser (chrome.i18n / navigator.languages), else an explicit
 * choice from the popup. Shared by popup and overlay, so a change applies everywhere instantly.
 */
export const localePreference = storage.defineItem<string>('local:ui.locale.v1', { fallback: 'auto' });
