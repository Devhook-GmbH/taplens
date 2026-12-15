import { describe, expect, it } from 'vitest';
import { audienceState } from './audience';

const subscribed = { unsubscribed: false };
const unsubscribed = { unsubscribed: true };

describe('audienceState', () => {
  it('no contacts: empty (Resend would refuse the send with 422)', () => {
    expect(audienceState([], false)).toBe('empty');
  });

  it('only unsubscribed contacts on the only page: nobody to reach', () => {
    expect(audienceState([unsubscribed, unsubscribed], false)).toBe('all-unsubscribed');
  });

  it('one subscriber is enough', () => {
    expect(audienceState([unsubscribed, subscribed], false)).toBe('reachable');
  });

  it('more pages may hold subscribers: never skip a real audience', () => {
    expect(audienceState([unsubscribed], true)).toBe('reachable');
  });
});
