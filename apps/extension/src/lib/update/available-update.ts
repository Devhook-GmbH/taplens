/**
 * "A newer TapLens is ready" (ADR-0052). The browser downloads store updates on its own; while the
 * extension is busy (a dashboard tab open, a match in progress) it holds the new version back and
 * fires `runtime.onUpdateAvailable` with its number. The background stores that number; the
 * dashboard shows it, linked to the store listing the installed copy came from. No request of ours:
 * the browser's own update check is the only source.
 */

/** Chrome's version format: one to four dot-separated integers (0–65535), no leading zeros. */
const VERSION = /^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){0,3}$/;

const parts = (version: string): number[] => version.split('.').map(Number);

/** Is `candidate` a well-formed version strictly newer than `current`? Missing parts count as 0. */
export const isNewerVersion = (candidate: string, current: string): boolean => {
  if (!VERSION.test(candidate) || !VERSION.test(current)) return false;
  const a = parts(candidate);
  const b = parts(current);
  for (let i = 0; i < 4; i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
};

/** The stored pending version (untrusted on read), if it is newer than the running one; else null. */
export const availableUpdate = (stored: unknown, current: string): string | null =>
  typeof stored === 'string' && isNewerVersion(stored, current) ? stored : null;

/**
 * Store listings by the update server the browser itself stamped into the installed manifest
 * (`update_url`): public third-party origins, not configuration. The listing id is the installed
 * extension's own id, so the link always names the copy the user has. Unpacked, self-hosted and
 * Firefox installs carry no such server: no link, so no indicator.
 */
const LISTINGS: Readonly<Record<string, (id: string) => string>> = {
  'clients2.google.com': (id) => `https://chromewebstore.google.com/detail/${id}`,
  'edge.microsoft.com': (id) => `https://microsoftedge.microsoft.com/addons/detail/${id}`,
};

/** Chromium extension ids: 32 letters a–p. */
const EXTENSION_ID = /^[a-p]{32}$/;

export const storeListingUrl = (manifest: { readonly update_url?: unknown }, id: string): string | null => {
  if (typeof manifest.update_url !== 'string' || !EXTENSION_ID.test(id)) return null;
  let host: string;
  try {
    const url = new URL(manifest.update_url);
    if (url.protocol !== 'https:') return null;
    host = url.hostname;
  } catch {
    return null;
  }
  return Object.hasOwn(LISTINGS, host) ? (LISTINGS[host]?.(id) ?? null) : null;
};
