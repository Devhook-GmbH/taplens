import * as z from 'zod/mini';
import { useEnglishErrors } from '../zod.ts';

export class EnvValidationError extends Error {
  constructor(
    readonly label: string,
    readonly issues: readonly string[],
  ) {
    super(
      `[env:${label}] invalid configuration:\n${issues.map((i) => `  • ${i}`).join('\n')}\n` +
        'Values are injected from GitHub Secrets/Variables in CI, or from an untracked .env locally. ' +
        'See docs/setup-secrets.md.',
    );
    this.name = 'EnvValidationError';
  }
}

/**
 * Validate an environment source against a schema and fail fast.
 * SECURITY: error messages contain only variable NAMES and rule descriptions — never values.
 */
export const parseEnv = <S extends z.core.$ZodType>(
  schema: S,
  source: Record<string, unknown>,
  label: string,
): z.infer<S> => {
  useEnglishErrors();
  const result = z.safeParse(schema, source);
  if (result.success) return result.data;
  const issues = result.error.issues.map((issue) => {
    const key = issue.path.join('.') || '(root)';
    return issue.code === 'invalid_type' && issue.input === undefined
      ? `${key}: missing`
      : `${key}: ${issue.message}`;
  });
  throw new EnvValidationError(label, issues);
};
