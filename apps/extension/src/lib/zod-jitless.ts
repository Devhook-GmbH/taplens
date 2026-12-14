import { configureZodForCsp } from '@taplens/shared/zod';

/**
 * MV3 extension pages forbid `eval`/`new Function` (CSP): jitless parsing, plus the English issue
 * messages classic zod registered by default (shared schemas use `zod/mini`, ADR-0018).
 * Import this module first in every entrypoint.
 */
configureZodForCsp();
