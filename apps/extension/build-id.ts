import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** Runtime sources compiled into the extension (tests excluded): what the build id fingerprints. */
export const BUILD_ID_ROOTS = ['apps/extension/src', 'packages/shared/src', 'packages/ui/src'] as const;

const isTest = (file: string) =>
  /\.(test|perf\.test)\.[cm]?[jt]sx?$/.test(file) || file.includes('__tests__');

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walk(full);
      return entry.isFile() && !isTest(full) ? [full] : [];
    })
    .sort();

/**
 * A deterministic id of this build (ADR-0037): a hash of the runtime sources, so the same sources
 * always give the same id (AMO rebuilds byte for byte) and any code change gives a new one. Compiled
 * into every bundle (background, pages, content scripts): a page whose background answers with
 * another id talks to an older or newer build (an unpacked extension rebuilt but not reloaded).
 */
export const computeBuildId = (repoRoot: string): string => {
  const hash = createHash('sha256');
  for (const root of BUILD_ID_ROOTS)
    for (const file of walk(path.join(repoRoot, root))) {
      hash.update(path.relative(repoRoot, file).split(path.sep).join('/'));
      hash.update('\0');
      hash.update(readFileSync(file));
      hash.update('\0');
    }
  return hash.digest('hex').slice(0, 16);
};
