import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentScriptContext } from 'wxt/utils/content-script-context';
import {
  guardOrphan,
  isContextInvalidatedError,
  isExtensionContextGone,
  isOrphanFailure,
} from './extension-context';

/** The runtime as Chrome leaves it: `id` is cleared once the extension is updated/reloaded/disabled. */
const runtime = vi.hoisted(() => ({ id: 'taplens-test' as string | undefined }));
vi.mock('wxt/browser', () => ({ browser: { runtime } }));

const invalidated = () => new Error('Extension context invalidated.');

beforeEach(() => {
  runtime.id = 'taplens-test';
});

describe('orphan failure classification', () => {
  it.each([
    ['Chrome error', invalidated(), true],
    ['wrapped in a cause', new Error('match.save failed', { cause: invalidated() }), true],
    ['a genuine bug', new TypeError("Cannot read properties of undefined (reading 'name')"), false],
    ['a non-error value', 'Extension context invalidated.', false],
  ])('%s', (_label, error, expected) => {
    expect(isContextInvalidatedError(error)).toBe(expected);
    expect(isOrphanFailure(error)).toBe(expected);
  });

  it('treats every failure as an orphan one once the runtime is gone', () => {
    expect(isExtensionContextGone()).toBe(false);
    runtime.id = undefined;
    expect(isExtensionContextGone()).toBe(true);
    expect(isOrphanFailure(new TypeError('anything'))).toBe(true);
  });
});

describe('guardOrphan', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('retires the content script once the extension is gone, then stops polling', () => {
    const ctx = new ContentScriptContext('test');
    const cleanup = vi.fn();
    ctx.onInvalidated(cleanup);
    guardOrphan(ctx, 1_000);

    vi.advanceTimersByTime(5_000);
    expect(cleanup).not.toHaveBeenCalled();

    runtime.id = undefined; // the extension was updated under the open page
    vi.advanceTimersByTime(1_000);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('retire() acts on an invalidated-context error, deferred out of the current call', () => {
    const ctx = new ContentScriptContext('test');
    const cleanup = vi.fn();
    ctx.onInvalidated(cleanup);
    const guard = guardOrphan(ctx, 60_000);

    guard.retire();
    expect(cleanup).not.toHaveBeenCalled(); // never synchronously (React may be committing)
    vi.advanceTimersByTime(0);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(ctx.isInvalid).toBe(true);

    guard.retire(); // idempotent
    vi.advanceTimersByTime(0);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });
});
