import { config } from 'zod';

/**
 * The strict CSP forbids eval/`new Function`. Zod 4 would probe for it to JIT-compile parsers;
 * Chromium swallows the attempt but Firefox reports a CSP violation. Jitless mode skips the probe.
 * Import this module first in every client island that validates data with Zod.
 */
config({ jitless: true });
