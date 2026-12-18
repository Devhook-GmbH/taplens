/**
 * The optional manifest `key` of local unpacked builds (TAPLENS_DEV_MANIFEST_KEY, ADR-0056). Without
 * one, Chromium derives an unpacked extension's id from its folder path: another folder is another id,
 * and another id is another, empty, storage. With one, the id follows the key. Store packages never
 * carry it: the Chrome Web Store assigns the id, and a CI build refuses the variable outright.
 */

/** The manifest fields to add: `key` only for a Chromium target, and never in CI. */
export const devManifestKey = (input: {
  readonly browser: string;
  readonly key: string | undefined;
  readonly ci: boolean;
}): { key?: string } => {
  if (!input.key) return {};
  if (input.ci)
    throw new Error(
      '[env] TAPLENS_DEV_MANIFEST_KEY is for local unpacked builds only: unset it in CI (docs/setup-secrets.md §7)',
    );
  return input.browser === 'firefox' ? {} : { key: input.key };
};

/** The manifest of a store package without `key`; null when it has none (nothing to rewrite). */
export const withoutManifestKey = (manifestJson: string): string | null => {
  const manifest = JSON.parse(manifestJson) as Record<string, unknown>;
  if (!('key' in manifest)) return null;
  const { key: _key, ...rest } = manifest;
  return JSON.stringify(rest);
};
