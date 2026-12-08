import { parseEnv, WebEnvSchema } from '@taplens/shared/env';

/** Validated, typed build-time configuration. Import this — never read import.meta.env directly. */
export const env = parseEnv(WebEnvSchema, import.meta.env, 'web');
