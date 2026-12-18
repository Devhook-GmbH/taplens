import { storage } from 'wxt/utils/storage';

/** User preferences (chrome.storage). Keys are versioned so migrations stay explicit. */
export const overlayCollapsed = storage.defineItem<boolean>('local:overlay.collapsed.v1', {
  fallback: false,
});

/**
 * Where the player dragged the overlay: top-left `{ x, y }` in CSS px, `null` = default bottom-right
 * anchor. Untrusted on read (validated with `parseOverlayPosition`, anything else = default).
 */
export const overlayPosition = storage.defineItem<unknown>('local:overlay.position.v1', { fallback: null });

/**
 * Size the player gave the expanded overlay by dragging an edge or corner: `{ width, height }` in CSS
 * px, `null` = default size. Untrusted on read (`parseOverlaySize`: anything else, or a size too small
 * to use, = default).
 */
export const overlaySize = storage.defineItem<unknown>('local:overlay.size.v1', { fallback: null });

/**
 * Colour theme of every surface (dashboard, popup, in-game overlay): 'dark' (default), 'light',
 * 'endstep' or 'system'; validated on read (lib/theme.ts). The key keeps its 0.3.0 name on purpose:
 * renaming it would lose the choice of players who update. Until 0.3.x an unset value meant 'system'.
 */
export const themePreference = storage.defineItem<string>('local:dashboard.theme.v1', { fallback: 'dark' });

/**
 * Anonymous sideboard telemetry is OFF until the user turns it on: explicit opt-in (consent, EDPB
 * Guidelines 2/2023 on Art. 5(3) ePrivacy). A new key on purpose: the former `telemetry.optOut.v1`
 * (on by default) is never read, so an update can never opt anyone in.
 */
export const telemetryOptIn = storage.defineItem<boolean>('local:telemetry.optIn.v1', {
  fallback: false,
});

/**
 * UI language: "auto" follows the browser (chrome.i18n / navigator.languages), else an explicit
 * choice from the popup. Shared by popup and overlay, so a change applies everywhere instantly.
 */
export const localePreference = storage.defineItem<string>('local:ui.locale.v1', { fallback: 'auto' });

/**
 * Version number of a store update the browser downloaded but holds back while TapLens is busy
 * (`runtime.onUpdateAvailable`, ADR-0052). Untrusted on read (`availableUpdate`): shown only while it
 * is ahead of the running version, so it goes stale on its own once the update installs.
 */
export const pendingUpdateVersion = storage.defineItem<unknown>('local:update.available.v1', {
  fallback: null,
});

/** The deck the player is playing (id of a stored deck, '' = none). Read by the background on save. */
export const activeDeckId = storage.defineItem<string>('local:deck.active.v1', { fallback: '' });

/**
 * Published metagame catalogue (ADR-0019): ETag, last check and the validated copy. Validated on read
 * (catalogue-sync.ts); a corrupt value falls back to the bundled seed.
 */
export const metagameCache = storage.defineItem<unknown>('local:metagame.catalogue.v1', { fallback: null });

/**
 * What TapLens last read of each of the player's saved decks on the game client (ADR-0026): name,
 * format, card count and when, so only new or changed decks are read again. Validated on read.
 */
export const endstepDeckIndex = storage.defineItem<unknown>('local:decks.endstep-index.v1', {
  fallback: null,
});

/**
 * The game client's public metagame per format (ADR-0026), last good copy, validated on read
 * (endstep-metagame-sync.ts); a corrupt value means "no live data": the catalogue above is used.
 */
export const liveMetagameCache = storage.defineItem<unknown>('local:metagame.endstep.v1', { fallback: null });

/**
 * Deck names the player typed for unlisted opponents (ADR-0045): device only, validated on read
 * (custom-archetypes.ts). Never part of telemetry; matches refer to them by an id with no text.
 */
export const customArchetypes = storage.defineItem<unknown>('local:archetypes.custom.v1', { fallback: [] });

/**
 * Optional account (ADR-0017): the Supabase session (tokens stay in this extension's local storage,
 * never in sync storage) and the sync bookkeeping. Both are validated on read (account-service.ts).
 */
export const accountSession = storage.defineItem<unknown>('local:account.session.v1', { fallback: null });
export const syncState = storage.defineItem<unknown>('local:sync.state.v1', { fallback: null });

/**
 * Copy of the user's IndexedDB data taken just before the last schema upgrade (migration-guard.ts),
 * kept until the next upgrade replaces it. Local only, never synced or sent anywhere.
 */
export const preMigrationSnapshot = storage.defineItem<unknown>('local:storage.preMigrationSnapshot.v1', {
  fallback: null,
});
