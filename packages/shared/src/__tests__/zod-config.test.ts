import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import { configureZodForCsp, useEnglishErrors } from '../zod.ts';

describe('zod/mini runtime configuration', () => {
  it('gives the same English messages as classic zod, and is idempotent', () => {
    useEnglishErrors();
    useEnglishErrors();
    const result = z.safeParse(z.string().check(z.minLength(2)), 'x');
    expect(result.error?.issues[0]?.message).toBe('Too small: expected string to have >=2 characters');
  });

  it('enables jitless parsing for CSP-restricted extension pages', () => {
    configureZodForCsp();
    expect(z.core.globalConfig.jitless).toBe(true);
    expect(z.safeParse(z.strictObject({ a: z.string() }), { a: 'ok' }).success).toBe(true);
  });
});
