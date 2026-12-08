import { defineConfig } from 'vitest/config';
import { COVERAGE_FLOOR } from '../../vitest.coverage.ts';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      enabled: true, // always on: thresholds gate every `pnpm test`, not only CI
      provider: 'v8',
      include: ['src/**/*.ts'],
      // cli.ts is process glue (argv/exit) exercised by the CI quality job on the real build output.
      exclude: ['src/**/*.test.ts', 'src/cli.ts', 'src/test-utils.ts'],
      thresholds: COVERAGE_FLOOR,
    },
  },
});
