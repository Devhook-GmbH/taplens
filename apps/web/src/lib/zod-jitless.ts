import { configureZodForCsp } from '@taplens/shared/zod';

/**
 * The strict CSP forbids eval/`new Function`. Zod 4 would probe for it to JIT-compile parsers;
 * Chromium swallows the attempt but Firefox reports a CSP violation. Jitless mode skips the probe;
 * the English issue messages are the ones classic zod registered by default (ADR-0018).
 * Import this module first in every client island that validates data with Zod.
 */
configureZodForCsp();
