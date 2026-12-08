import { defineConfig } from 'vitest/config';

/**
 * Performance & memory suite for the match tracker (`pnpm test:perf`).
 * Kept apart from the unit suite: no coverage instrumentation (it would distort timings), one file
 * at a time, and `--expose-gc` so leak checks can force collections deterministically.
 */
export default defineConfig({
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.perf.test.ts'],
    pool: 'forks',
    execArgv: ['--expose-gc'],
    fileParallelism: false,
    testTimeout: 120_000,
    coverage: { enabled: false },
  },
});
