/** The two stores TapLens installs from. */
export type Store = 'chrome' | 'firefox';

/**
 * Which store the visitor's browser installs extensions from. Firefox and the Gecko forks that keep
 * `Firefox/<version>` in their user agent (LibreWolf, Waterfox, …) install from Firefox Add-ons;
 * every other browser gets the Chrome Web Store, which Chrome, Edge and Brave install from and which
 * stays the fallback for browsers TapLens does not support (Safari, Firefox for iOS).
 *
 * Runs in the page only (lib/store-links.ts): the user agent never leaves the browser, nothing is
 * stored, and the server-rendered link already works without it. Kept import-free so the client
 * bundle carries this function alone.
 */
export const storeForUserAgent = (userAgent: string): Store =>
  /\bFirefox\/\d/.test(userAgent) ? 'firefox' : 'chrome';
