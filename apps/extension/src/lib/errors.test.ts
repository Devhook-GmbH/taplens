import { describe, expect, it } from 'vitest';
import { isQuotaError, StorageFullError } from './errors';

const named = (name: string, inner?: Error) => Object.assign(new Error(name), { name, inner });

describe('isQuotaError', () => {
  it.each([
    ['direct DOMException', new DOMException('full', 'QuotaExceededError'), true],
    ['Dexie wrapper with inner quota error', named('AbortError', named('QuotaExceededError')), true],
    ['Dexie QuotaExceededError', named('QuotaExceededError'), true],
    ['other wrapper with inner quota error', named('DatabaseClosedError', named('QuotaExceededError')), true],
    ['unrelated error', named('ConstraintError'), false],
    ['non-error value', 'QuotaExceededError', false],
  ])('%s', (_label, error, expected) => {
    expect(isQuotaError(error)).toBe(expected);
  });

  it('StorageFullError keeps the cause', () => {
    const cause = new Error('x');
    expect(new StorageFullError(cause).cause).toBe(cause);
  });
});
