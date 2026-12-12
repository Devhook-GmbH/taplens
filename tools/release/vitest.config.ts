import { defineConfig } from 'vitest/config';
import { COVERAGE_FLOOR } from '../../vitest.coverage.ts';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    coverage: {
      enabled: true, // always on: thresholds gate every `pnpm test`, not only CI
      provider: 'v8',
      include: ['src/**/*.ts'],
      // CLI entrypoints (env + network + process exit): thin wrappers over the tested modules.
      exclude: ['src/**/*.test.ts', 'src/send-changelog-email.ts', 'src/print-cws-access-token.ts'],
      thresholds: COVERAGE_FLOOR,
    },
  },
});
