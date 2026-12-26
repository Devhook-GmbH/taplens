import { describe, expect, it } from 'vitest';
import { tabForKey } from './tab-keys';

describe('tabForKey', () => {
  const tabs = ['a', 'b', 'c'] as const;

  it('moves with the arrows, wrapping around, and jumps with Home and End', () => {
    expect(tabForKey(tabs, 'a', 'ArrowRight')).toBe('b');
    expect(tabForKey(tabs, 'c', 'ArrowRight')).toBe('a');
    expect(tabForKey(tabs, 'a', 'ArrowLeft')).toBe('c');
    expect(tabForKey(tabs, 'b', 'Home')).toBe('a');
    expect(tabForKey(tabs, 'b', 'End')).toBe('c');
  });

  it('ignores every other key', () => {
    expect(tabForKey(tabs, 'a', 'Enter')).toBeUndefined();
    expect(tabForKey(tabs, 'a', 'ArrowDown')).toBeUndefined();
  });
});
