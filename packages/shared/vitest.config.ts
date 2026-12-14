import { defineConfig } from 'vitest/config';
import { COVERAGE_FLOOR } from '../../vitest.coverage.ts';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // Deterministic dates: Date.parse of an offset-less string uses the local time zone (the
    // validation fingerprint in zod-parity.test.ts must be identical on every machine and in CI).
    env: { TZ: 'UTC' },
    coverage: {
      enabled: true, // always on: thresholds gate every `pnpm test`, not only CI
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/**/index.ts'],
      // Pure domain code: held above the repo-wide floor.
      thresholds: { ...COVERAGE_FLOOR, lines: 90, functions: 90, statements: 90, branches: 85 },
    },
  },
});
