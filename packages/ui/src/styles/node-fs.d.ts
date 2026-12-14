/**
 * The one Node API the UI tests use (theme-contrast.test.ts reads the token stylesheets). The package
 * has no @types/node on purpose: its runtime code is browser-only.
 */
declare module 'node:fs' {
  export function readFileSync(path: URL, encoding: 'utf8'): string;
}
