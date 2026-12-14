import { ExtensionEnvSchema, parseEnv } from '@taplens/shared/env';

/** Validated build-time configuration. Import this — never read import.meta.env directly. */
export const env = parseEnv(ExtensionEnvSchema, import.meta.env, 'extension');

/**
 * The account + sync flag (ADR-0017) as a build-time constant, so a build with the flag off drops
 * the account code, chunk and strings entirely (dead-code elimination; bundle budget). Same value as
 * `env.WXT_ACCOUNT_SYNC`, which the schema has already validated at build start.
 */
export const ACCOUNT_SYNC: boolean = import.meta.env.WXT_ACCOUNT_SYNC === 'true';
