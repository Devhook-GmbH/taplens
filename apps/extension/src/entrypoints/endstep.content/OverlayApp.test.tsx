import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MatchDetector } from '../../lib/detection/match-detector';
import { type CollapsedPreference, OverlayApp } from './OverlayApp';

const preference = (overrides: Partial<CollapsedPreference> = {}): CollapsedPreference => ({
  getValue: vi.fn(async () => false),
  setValue: vi.fn(async () => undefined),
  watch: vi.fn(() => () => undefined),
  ...overrides,
});

const detector = () => new MatchDetector(document.createElement('div'));

describe('<OverlayApp />', () => {
  it('restores the persisted collapsed state', async () => {
    render(
      <OverlayApp
        detector={detector()}
        locale="en"
        preference={preference({ getValue: async () => true })}
      />,
    );
    expect(await screen.findByRole('button', { name: 'Open TapLens' })).toBeInTheDocument();
  });

  it('falls back to the expanded idle overlay when storage cannot be read', async () => {
    const pref = preference({
      getValue: () => Promise.reject(new Error('Extension context invalidated')),
      watch: () => {
        throw new Error('storage unavailable');
      },
    });
    render(<OverlayApp detector={detector()} locale="en" preference={pref} />);
    expect(await screen.findByText('Waiting for a match')).toBeInTheDocument();
  });

  it('still collapses (in memory) when persisting the preference fails', async () => {
    const user = userEvent.setup();
    const pref = preference({ setValue: vi.fn(() => Promise.reject(new Error('QuotaExceededError'))) });
    render(<OverlayApp detector={detector()} locale="it" preference={pref} />);
    await user.click(await screen.findByRole('button', { name: 'Riduci TapLens' }));
    expect(screen.getByRole('button', { name: 'Apri TapLens' })).toBeInTheDocument();
    expect(pref.setValue).toHaveBeenCalledWith(true);
  });

  it('follows preference changes made in another tab', async () => {
    let push: (value: boolean) => void = () => undefined;
    const pref = preference({
      watch: (cb) => {
        push = cb;
        return () => undefined;
      },
    });
    render(<OverlayApp detector={detector()} locale="en" preference={pref} />);
    await screen.findByText('Waiting for a match');
    push(true);
    expect(await screen.findByRole('button', { name: 'Open TapLens' })).toBeInTheDocument();
  });
});
