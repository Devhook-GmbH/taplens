import { config } from 'zod';

/**
 * MV3 extension pages forbid `eval`/`new Function` (CSP). Zod 4 would probe for them to JIT-compile
 * object parsers; jitless mode skips the probe (no CSP violation reports) and uses the interpreter.
 * Import this module first in every entrypoint.
 */
config({ jitless: true });
