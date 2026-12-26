import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { extensionMessages } from '../../locales';
import type { TrendPoint } from './deck-insights';
import { WinRateTrend } from './WinRateTrend';

const s = extensionMessages.en.dashboard;
const percent = (rate: number | null) => (rate === null ? '—' : `${Math.round(rate * 100)}%`);
const formatDate = (d: Date) => d.toISOString().slice(0, 10);
const points: TrendPoint[] = Array.from({ length: 12 }, (_, i) => ({
  matchId: `m${i}`,
  startedAt: new Date(Date.UTC(2026, 10, i + 1)).toISOString(),
  result: i % 3 === 0 ? 'loss' : 'win',
  rate: 0.5 + (i % 4) * 0.05,
}));

/** ResizeObserver stand-in reporting a fixed content box, like a wide dashboard card. */
const observeAs = (width: number, height: number) => {
  class FakeObserver {
    constructor(private readonly cb: ResizeObserverCallback) {}
    observe(target: Element) {
      this.cb([{ target, contentRect: { width, height } } as unknown as ResizeObserverEntry], this as never);
    }
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('ResizeObserver', FakeObserver);
};

const chart = () => screen.getByRole('img');
const markers = () => [...chart().querySelectorAll('circle[r="4"]')];

describe('WinRateTrend', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('draws at the measured size, so a wide card gets a full-width line', () => {
    observeAs(900, 128);
    render(<WinRateTrend s={s} locale="en" points={points} percent={percent} formatDate={formatDate} />);
    expect(chart().getAttribute('viewBox')).toBe('0 0 900 128');
    const xs = markers().map((c) => Number(c.getAttribute('cx')));
    expect(xs[0]).toBe(10);
    expect(xs.at(-1)).toBe(890);
    // The 50% reference spans the full width too.
    expect(chart().querySelector('line')?.getAttribute('x2')).toBe('890');
  });

  it('keeps its default drawing until it is measured', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    render(<WinRateTrend s={s} locale="en" points={points} percent={percent} formatDate={formatDate} />);
    expect(chart().getAttribute('viewBox')).toBe('0 0 320 120');
    expect(markers()).toHaveLength(points.length);
  });
});
