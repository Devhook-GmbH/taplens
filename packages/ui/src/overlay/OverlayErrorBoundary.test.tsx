import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OverlayErrorBoundary } from './OverlayErrorBoundary';

const Boom = (): never => {
  throw new Error('render failed');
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
});
