import { defineConfig } from 'vitest/config';
import { COVERAGE_FLOOR } from '../../vitest.coverage.ts';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      enabled: true, // always on: thresholds gate every `pnpm test`, not only CI
      provider: 'v8',
      // Logic modules only; pages/components are covered by the Playwright suite.
      include: ['src/lib/**/*.ts', 'src/i18n/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/i18n/types.ts'],
      thresholds: COVERAGE_FLOOR,
    },
  },
});
