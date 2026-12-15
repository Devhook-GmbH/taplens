import { type RefObject, useEffect, useState } from 'react';

export interface ScrollAffordance {
  /** The content is taller than the box: the box scrolls (and must be keyboard-reachable). */
  readonly scrollable: boolean;
  /** Content remains below the visible part: show the bottom fade. */
  readonly moreBelow: boolean;
}

export const NO_SCROLL: ScrollAffordance = { scrollable: false, moreBelow: false };

type Metrics = Pick<HTMLElement, 'scrollHeight' | 'clientHeight' | 'scrollTop'>;

/** 1 px tolerance: fractional layout sizes (page zoom, device pixel ratio) never report a phantom overflow. */
export const measureScroll = ({ scrollHeight, clientHeight, scrollTop }: Metrics): ScrollAffordance => {
  const scrollable = scrollHeight - clientHeight > 1;
  return { scrollable, moreBelow: scrollable && scrollTop + clientHeight < scrollHeight - 1 };
};

/**
 * Tracks whether `scroller` overflows and whether content remains below. Re-measures on scroll and
 * whenever the box or its `content` resizes (cards entering play, window resize). Without
 * ResizeObserver (old engines, tests) it still measures on mount and on scroll.
 */
export const useScrollAffordance = (
  scroller: RefObject<HTMLElement | null>,
  content: RefObject<HTMLElement | null>,
  enabled: boolean,
): ScrollAffordance => {
  const [state, setState] = useState(NO_SCROLL);
  useEffect(() => {
    const box = scroller.current;
    if (!enabled || !box) {
      setState(NO_SCROLL);
      return;
    }
    const update = () =>
      setState((previous) => {
        const next = measureScroll(box);
        return previous.scrollable === next.scrollable && previous.moreBelow === next.moreBelow
          ? previous
          : next;
      });
    update();
    box.addEventListener('scroll', update, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
    observer?.observe(box);
    if (content.current) observer?.observe(content.current);
    return () => {
      box.removeEventListener('scroll', update);
      observer?.disconnect();
    };
  }, [scroller, content, enabled]);
  return state;
};
