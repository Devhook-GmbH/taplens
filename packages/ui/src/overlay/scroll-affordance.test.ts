import { describe, expect, it } from 'vitest';
import { measureScroll } from './scroll-affordance';

describe('measureScroll', () => {
  it('content that fits is not scrollable', () => {
    expect(measureScroll({ scrollHeight: 400, clientHeight: 400, scrollTop: 0 })).toEqual({
      scrollable: false,
      moreBelow: false,
    });
  });

  it('ignores a sub-pixel overflow (page zoom, device pixel ratio)', () => {
    expect(measureScroll({ scrollHeight: 401, clientHeight: 400, scrollTop: 0 }).scrollable).toBe(false);
  });

  it('reports content below until the end is reached', () => {
    expect(measureScroll({ scrollHeight: 900, clientHeight: 400, scrollTop: 0 })).toEqual({
      scrollable: true,
      moreBelow: true,
    });
    expect(measureScroll({ scrollHeight: 900, clientHeight: 400, scrollTop: 499.5 }).moreBelow).toBe(false);
    expect(measureScroll({ scrollHeight: 900, clientHeight: 400, scrollTop: 500 })).toEqual({
      scrollable: true,
      moreBelow: false,
    });
  });
});
