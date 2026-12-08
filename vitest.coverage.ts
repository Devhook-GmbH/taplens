/**
 * Coverage floor enforced by every Vitest workspace (CI fails below it).
 * Packages may only raise these numbers, never lower them.
 */
export const COVERAGE_FLOOR = {
  lines: 85,
  branches: 80,
  functions: 85,
  statements: 85,
} as const;
