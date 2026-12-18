import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useAvailableUpdate } from './use-available-update';

/** The stored version of a held-back store update, with a way to change it live. */
const port = (initial: unknown = null, { failRead = false, deadContext = false } = {}) => {
  let listener: ((value: unknown) => void) | undefined;
  const unwatch = vi.fn();
  return {
    unwatch,
    getValue: vi.fn(async () => {
      if (failRead) throw new Error('Extension context invalidated.');
      return initial;
    }),
    watch: vi.fn((callback: (value: unknown) => void) => {
      if (deadContext) throw new Error('Extension context invalidated.');
      listener = callback;
      return unwatch;
    }),
    emit: (value: unknown) => listener?.(value),
  };
};

describe('useAvailableUpdate', () => {
  it('returns the stored version while it is ahead of the running one', async () => {
    const { result } = renderHook(() => useAvailableUpdate(port('0.6.0'), '0.5.0'));
    await waitFor(() => expect(result.current).toBe('0.6.0'));
  });

  it.each([
    ['the running version', '0.5.0'],
    ['an older version', '0.4.9'],
    ['nothing stored', null],
    ['a malformed value', '0.6.0-beta'],
    ['a value of the wrong type', { version: '0.6.0' }],
  ])('returns null for %s', async (_case, stored) => {
    const pending = port(stored);
    const { result } = renderHook(() => useAvailableUpdate(pending, '0.5.0'));
    await waitFor(() => expect(pending.getValue).toHaveBeenCalled());
    expect(result.current).toBeNull();
  });

  it('follows the stored value live: appears when the browser holds an update back, goes once installed', async () => {
    const pending = port(null);
    const { result } = renderHook(() => useAvailableUpdate(pending, '0.5.0'));
    await waitFor(() => expect(pending.watch).toHaveBeenCalled());
    act(() => pending.emit('0.5.1'));
    expect(result.current).toBe('0.5.1');
    act(() => pending.emit(null));
    expect(result.current).toBeNull();
  });

  it('stays null and never throws when the extension context is gone', async () => {
    const pending = port('0.6.0', { failRead: true, deadContext: true });
    const { result, unmount } = renderHook(() => useAvailableUpdate(pending, '0.5.0'));
    await waitFor(() => expect(pending.getValue).toHaveBeenCalled());
    expect(result.current).toBeNull();
    expect(() => unmount()).not.toThrow();
  });

  it('stops watching on unmount and ignores a late read', async () => {
    let resolve: (value: unknown) => void = () => undefined;
    const pending = port();
    pending.getValue.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    const { result, unmount } = renderHook(() => useAvailableUpdate(pending, '0.5.0'));
    unmount();
    expect(pending.unwatch).toHaveBeenCalled();
    await act(async () => resolve('0.6.0'));
    expect(result.current).toBeNull();
  });
});
