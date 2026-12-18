import { defineConfig } from 'vitest/config';
import { COVERAGE_FLOOR } from '../../vitest.coverage.ts';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      enabled: true, // always on: thresholds gate every `pnpm test`, not only CI
      provider: 'v8',
      include: ['src/**/*.ts'],
      // CLI entrypoint (env + network + process exit): a thin wrapper over the tested modules.
      exclude: ['src/**/*.test.ts', 'src/reconcile.ts'],
      thresholds: COVERAGE_FLOOR,
    },
  },
});
