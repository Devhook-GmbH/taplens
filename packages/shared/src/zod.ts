import { config, core } from 'zod/mini';
import en from 'zod/v4/locales/en.js';

/**
 * Error messages identical to classic `zod`: classic registers the English locale the first time
 * a schema is built, `zod/mini` registers none (generic "Invalid input"). Called by the entry points
 * (extension, admin page, Edge Functions) and by every helper that turns issues into text, so issue
 * messages stay exactly what they were before the move to `zod/mini` (ADR-0018). Idempotent; an
 * explicit locale set elsewhere wins, as in classic.
 */
export const useEnglishErrors = (): void => {
  if (!core.globalConfig.localeError) config(en());
};

/**
 * MV3 extension pages forbid `eval`/`new Function` (CSP): jitless mode skips Zod's JIT probe (no CSP
 * violation reports) and parses with the interpreter. Same English messages as classic.
 */
export const configureZodForCsp = (): void => {
  useEnglishErrors();
  config({ jitless: true });
};
