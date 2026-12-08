import { defineConfig } from 'vitest/config';
import { COVERAGE_FLOOR } from '../../vitest.coverage.ts';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    // Component tests opt into happy-dom per file (`@vitest-environment happy-dom`); logic stays in Node.
    setupFiles: ['./vitest.setup.ts'],
    coverage: {
      enabled: true, // always on: thresholds gate every `pnpm test`, not only CI
      provider: 'v8',
      // Logic modules and the admin island; landing pages/components are covered by Playwright.
      include: ['src/lib/**/*.ts', 'src/i18n/**/*.ts', 'src/admin/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/i18n/types.ts',
        // Composition root (real adapters + browser globals): covered by the admin E2E suite.
        'src/admin/AdminIsland.tsx',
      ],
      thresholds: COVERAGE_FLOOR,
    },
  },
});
