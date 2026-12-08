/**
 * Coverage policy: every Vitest config enforces the shared floor (vitest.coverage.ts) on plain
 * `pnpm test`, and the floor itself never drops below the agreed minimum. Packages may raise it.
 */
export const MINIMUM_FLOOR = { lines: 85, branches: 80, functions: 85, statements: 85 } as const;

/** Parses `export const COVERAGE_FLOOR = { lines: 85, … }` without executing the file. */
export const parseCoverageFloor = (source: string): Record<string, number> => {
  const body = source.match(/COVERAGE_FLOOR\s*=\s*\{([^}]*)\}/)?.[1] ?? '';
  return Object.fromEntries(
    [...body.matchAll(/(\w+)\s*:\s*(\d+(?:\.\d+)?)/g)].map((m) => [m[1], Number(m[2])]),
  );
};

export const floorProblems = (source: string): string[] => {
  const floor = parseCoverageFloor(source);
  return Object.entries(MINIMUM_FLOOR).flatMap(([metric, min]) =>
    (floor[metric] ?? 0) >= min
      ? []
      : [`vitest.coverage.ts: ${metric} floor must be ≥ ${min} (found ${floor[metric] ?? 'none'})`],
  );
};

/** A unit-test Vitest config must enable coverage and use the shared floor for its thresholds. */
export const vitestConfigProblems = (file: string, source: string): string[] => {
  const problems: string[] = [];
  if (!/coverage:\s*\{[\s\S]*?enabled:\s*true/.test(source))
    problems.push(`${file}: coverage must be enabled (blocking on pnpm test)`);
  if (!/import\s*\{\s*COVERAGE_FLOOR\s*\}\s*from\s*'[./]*vitest\.coverage(?:\.ts)?'/.test(source)) {
    problems.push(`${file}: must import COVERAGE_FLOOR from vitest.coverage.ts`);
  }
  if (!/thresholds:\s*(?:COVERAGE_FLOOR|\{\s*\.\.\.COVERAGE_FLOOR)/.test(source)) {
    problems.push(`${file}: thresholds must be COVERAGE_FLOOR (or spread it to raise values)`);
  }
  return problems;
};
