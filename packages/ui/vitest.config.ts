import { defineConfig } from 'vitest/config';
import { COVERAGE_FLOOR } from '../../vitest.coverage.ts';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    include: ['src/**/*.test.tsx'],
    coverage: {
      enabled: true, // always on: thresholds gate every `pnpm test`, not only CI
      provider: 'v8',
      include: ['src/**/*.tsx'],
      exclude: ['src/**/*.test.tsx'],
      thresholds: COVERAGE_FLOOR,
    },
  },
});
