import { describe, expect, it, vi } from 'vitest';
import { watchSafely } from './safe-watch';

const invalidated = () => {
  throw new Error('Extension context invalidated.');
};

describe('watchSafely', () => {
  it('subscribes and unsubscribes like the item itself', () => {
    const unwatch = vi.fn();
    const item = { watch: vi.fn(() => unwatch) };
    const callback = vi.fn();
    const stop = watchSafely(item, callback);
    expect(item.watch).toHaveBeenCalledWith(callback);
    stop();
    expect(unwatch).toHaveBeenCalledTimes(1);
  });

  it('never throws when the context dies before subscribing', () => {
    const stop = watchSafely({ watch: invalidated }, () => undefined);
    expect(() => stop()).not.toThrow();
  });

  it('never throws from the cleanup when the context died meanwhile (React effect cleanup)', () => {
    const stop = watchSafely({ watch: () => invalidated }, () => undefined);
    expect(() => stop()).not.toThrow();
  });
});
