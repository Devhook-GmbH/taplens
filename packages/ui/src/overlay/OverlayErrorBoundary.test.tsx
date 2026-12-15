import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OverlayErrorBoundary } from './OverlayErrorBoundary';

const Boom = (): never => {
  throw new Error('render failed');
};

/** Fails while `flaky.fail` is set (a transient fault). */
const flaky = { fail: true };
const Flaky = () => {
  if (flaky.fail) throw new Error('odd state');
  return <p>back</p>;
};

describe('<OverlayErrorBoundary />', () => {
  it('renders children when nothing fails', () => {
    render(
      <OverlayErrorBoundary>
        <p>ok</p>
      </OverlayErrorBoundary>,
    );
    expect(screen.getByText('ok')).toBeInTheDocument();
  });

  it('shows an inert fallback icon and reports the error', () => {
    const onError = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <OverlayErrorBoundary onError={onError} label="TapLens non disponibile">
        <Boom />
      </OverlayErrorBoundary>,
    );
    expect(screen.getByRole('status', { name: 'TapLens non disponibile' })).toBeInTheDocument();
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'render failed' }),
      expect.anything(),
    );
  });

  it('survives a throwing error reporter', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <OverlayErrorBoundary
        onError={() => {
          throw new Error('reporter down');
        }}
      >
        <Boom />
      </OverlayErrorBoundary>,
    );
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('renders the overlay again after a transient failure', () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    flaky.fail = true;
    render(
      <OverlayErrorBoundary retryMs={1000}>
        <Flaky />
      </OverlayErrorBoundary>,
    );
    expect(screen.getByRole('status')).toBeInTheDocument();
    flaky.fail = false;
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByText('back')).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('never retries an unrecoverable failure, but still reports it', () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onError = vi.fn();
    const isUnrecoverable = vi.fn(() => true);
    flaky.fail = true;
    const { unmount } = render(
      <OverlayErrorBoundary retryMs={10} onError={onError} isUnrecoverable={isUnrecoverable}>
        <Flaky />
      </OverlayErrorBoundary>,
    );
    flaky.fail = false; // a retry would now succeed: it must not happen
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText('back')).not.toBeInTheDocument();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(isUnrecoverable).toHaveBeenCalledWith(expect.objectContaining({ message: 'odd state' }));
    unmount();
    vi.useRealTimers();
  });

  it('retries as usual when the classifier itself throws', () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    flaky.fail = true;
    render(
      <OverlayErrorBoundary
        retryMs={10}
        isUnrecoverable={() => {
          throw new Error('classifier down');
        }}
      >
        <Flaky />
      </OverlayErrorBoundary>,
    );
    flaky.fail = false;
    act(() => vi.advanceTimersByTime(10));
    expect(screen.getByText('back')).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('keeps the fallback when the overlay keeps failing', () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onError = vi.fn();
    const { unmount } = render(
      <OverlayErrorBoundary retryMs={10} maxFailures={2} onError={onError}>
        <Boom />
      </OverlayErrorBoundary>,
    );
    for (let i = 0; i < 5; i++) act(() => vi.advanceTimersByTime(10));
    expect(onError).toHaveBeenCalledTimes(3); // first failure + two retries, then it gives up
    expect(screen.getByRole('status')).toBeInTheDocument();
    unmount();
    vi.useRealTimers();
  });
});
