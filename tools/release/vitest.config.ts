import { defineConfig } from 'vitest/config';
import { COVERAGE_FLOOR } from '../../vitest.coverage.ts';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      enabled: true, // always on: thresholds gate every `pnpm test`, not only CI
      provider: 'v8',
      include: ['src/**/*.ts'],
      // CLI entrypoint (network + process exit) is exercised in CI with DRY_RUN.
      exclude: ['src/**/*.test.ts', 'src/send-changelog-email.ts'],
      thresholds: COVERAGE_FLOOR,
    },
  },
});
