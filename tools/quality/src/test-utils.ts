import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** Creates a throwaway directory tree from a { relativePath: content } map. */
export const fixtureDir = (files: Record<string, string | Buffer>): string => {
  const root = mkdtempSync(path.join(tmpdir(), 'taplens-quality-'));
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(root, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return root;
};
