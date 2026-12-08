import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { demoOverlayModel, idleOverlayModel } from './demo-model';
import { Overlay } from './Overlay';

describe('<Overlay />', () => {
  it('collapses to a single icon button and expands again', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Overlay model={demoOverlayModel} onCollapsedChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Collapse TapLens' }));
    expect(screen.queryByRole('region', { name: 'TapLens' })).not.toBeInTheDocument();
    const expand = screen.getByRole('button', { name: 'Open TapLens' });
    expect(expand).toHaveAttribute('aria-expanded', 'false');

    await user.click(expand);
    expect(screen.getByRole('region', { name: 'TapLens' })).toBeInTheDocument();
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  it('collapses with Escape', async () => {
    const user = userEvent.setup();
    render(<Overlay model={demoOverlayModel} />);
    await user.click(screen.getByRole('tab', { name: 'Opponent' }));
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Open TapLens' })).toBeInTheDocument();
  });

  it('shows archetype estimate and opponent cards, then draw odds', async () => {
    const user = userEvent.setup();
    render(<Overlay model={demoOverlayModel} locale="it" />);
    expect(screen.getByText('Izzet Prowess')).toBeInTheDocument();
    expect(screen.getByText('72%')).toBeInTheDocument();
    expect(screen.getByText('Monastery Swiftspear')).toBeInTheDocument();
    expect(screen.getByText(/Di pesca/)).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Mie pescate' }));
    expect(screen.getByRole('tab', { name: 'Mie pescate' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Counterspell')).toBeInTheDocument();
    expect(screen.getByText('41 carte nel grimorio')).toBeInTheDocument();
  });

  it('renders the idle state without tabs', () => {
    render(<Overlay model={idleOverlayModel} />);
    expect(screen.getByText('Waiting for a match')).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });

  it('shows the live dot on the collapsed button only while in game', () => {
    const { container, rerender } = render(<Overlay model={demoOverlayModel} collapsed />);
    expect(container.querySelector('.animate-pulse-dot')).not.toBeNull();
    rerender(<Overlay model={idleOverlayModel} collapsed />);
    expect(container.querySelector('.animate-pulse-dot')).toBeNull();
  });

  it('shows the empty opponent state', () => {
    render(<Overlay model={{ ...demoOverlayModel, opponentCards: [], archetypes: [] }} />);
    expect(screen.getByText('No cards seen yet')).toBeInTheDocument();
  });
});
