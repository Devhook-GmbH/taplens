import { ExtensionEnvSchema, parseEnv } from '@taplens/shared/env';

/** Validated build-time configuration. Import this — never read import.meta.env directly. */
export const env = parseEnv(ExtensionEnvSchema, import.meta.env, 'extension');
