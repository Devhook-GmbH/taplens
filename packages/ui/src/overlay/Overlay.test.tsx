import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { demoOverlayModel, idleOverlayModel } from './demo-model';
import { Overlay } from './Overlay';

const panel = () => screen.getByRole('region', { name: 'TapLens' });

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
    expect(panel()).toBeInTheDocument();
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  it('collapses with Escape and keeps keyboard focus on the replacing control', async () => {
    const user = userEvent.setup();
    render(<Overlay model={demoOverlayModel} />);
    await user.tab(); // focus inside the panel (its first control)
    expect(panel()).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard('{Escape}');
    const expand = screen.getByRole('button', { name: 'Open TapLens' });
    expect(expand).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Collapse TapLens' })).toHaveFocus();
  });

  it('shows both columns at once, one card per row: my deck with draw odds, the opponent with archetype and cards', () => {
    render(<Overlay model={demoOverlayModel} locale="it" />);
    const deck = screen.getByRole('region', { name: 'Mio mazzo' });
    const opponent = screen.getByRole('region', { name: 'Avversario' });
    expect(deck).toHaveTextContent('Azorius Control');
    expect(deck).toHaveTextContent('Sincronizzato');
    expect(deck).toHaveTextContent('41/60'); // library counter
    expect(within(deck).getByText('Carte rimaste nel grimorio: 41 su 60')).toBeInTheDocument();
    const rows = within(deck).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent?.slice(0, r.textContent.indexOf(', ')))).toEqual([
      '7/9Island',
      '4/4Counterspell',
      '3/4Consider',
      '2/3Memory Deluge',
      '1/2Brazen Borrower',
      '0/1Jace',
    ]);
    expect(rows[5]).toHaveTextContent('0/1Jace, the Mind Sculptor');
    expect(rows[1]).toHaveTextContent('10%'); // 4 / 41
    expect(rows[1]).toHaveTextContent('4 su 4 rimaste');
    expect(rows[5]).not.toHaveTextContent('%'); // none left: stays in place, without odds
    expect(opponent).toHaveTextContent('Izzet Prowess');
    expect(opponent).toHaveTextContent('72%');
    expect(opponent).toHaveTextContent('Modern');
    const seen = within(opponent).getAllByRole('listitem');
    expect(seen[0]).toHaveTextContent('2×Monastery Swiftspear');
    expect(within(opponent).getAllByRole('img', { name: 'Carta tipica di Izzet Prowess' })).toHaveLength(3);
    // Columns take their natural height: no nested scroll region, no extra tab stop.
    expect(deck).not.toHaveAttribute('tabindex');
    expect(opponent).not.toHaveAttribute('tabindex');
  });

  it('height: in game one scroll body under the header (CSS-capped); the landing demo has none', () => {
    const { unmount } = render(<Overlay model={demoOverlayModel} />);
    const bodies = panel().querySelectorAll('[data-scroll-body]');
    expect(bodies).toHaveLength(1);
    // One named tab stop, so keyboard users can scroll to rows that hold no control.
    expect(screen.getByRole('group', { name: 'TapLens' })).toHaveAttribute('tabindex', '0');
    // The columns live inside it and are plain sections: no nested scroll regions, no extra tab stops.
    expect(within(bodies[0] as HTMLElement).getByRole('region', { name: 'My deck' })).not.toHaveAttribute(
      'tabindex',
    );
    expect(panel().querySelector('header')?.closest('[data-scroll-body]')).toBeNull();
    unmount();
    render(<Overlay model={demoOverlayModel} placement="inline" />);
    expect(panel().querySelector('[data-scroll-body]')).toBeNull();
  });

  it('shows no format pill until the format is known', () => {
    const { format: _, ...unknown } = demoOverlayModel;
    render(<Overlay model={unknown} />);
    expect(screen.getByRole('region', { name: 'Opponent' })).not.toHaveTextContent(/Pauper|Modern/);
  });

  it('labels a revision and a list not saved yet', () => {
    const deck = demoOverlayModel.deck as NonNullable<typeof demoOverlayModel.deck>;
    const { rerender } = render(
      <Overlay
        model={{ ...demoOverlayModel, deck: { ...deck, badge: { kind: 'revision', added: 2, removed: 1 } } }}
      />,
    );
    const column = () => screen.getByRole('region', { name: 'My deck' });
    expect(column()).toHaveTextContent('Rev +2/−1');
    expect(column()).toHaveTextContent('2 cards in and 1 out, compared with your saved deck');
    const { name: _, badge: __, ...unnamed } = deck;
    rerender(<Overlay model={{ ...demoOverlayModel, deck: unnamed }} />);
    expect(column()).toHaveTextContent('Your deck on the game client');
    rerender(<Overlay model={{ ...demoOverlayModel, deck: { ...deck, badge: { kind: 'exact' } } }} />);
    expect(column()).toHaveTextContent('Exact');
  });

  it('without a deck list, lists the cards drawn and played, never stuck on a picker hint', () => {
    const { deck: _, ...model } = demoOverlayModel;
    const { rerender } = render(<Overlay model={{ ...model, drawsUnavailable: 'no-deck' }} />);
    const column = () => screen.getByRole('region', { name: 'My deck' });
    expect(within(column()).getByRole('status')).toHaveTextContent(
      'TapLens reads your deck from the game client',
    );
    expect(column()).not.toHaveTextContent(/popup/i);
    rerender(
      <Overlay
        model={{
          ...model,
          ownCards: [
            { name: 'Ephemerate', count: 2 },
            { name: 'Island', count: 1 },
          ],
        }}
      />,
    );
    expect(column()).toHaveTextContent('Drawn and played');
    expect(
      within(column())
        .getAllByRole('listitem')
        .map((r) => r.textContent),
    ).toEqual(['2×Ephemerate', '1×Island']);
  });

  it('explains in one line why exact draw odds are not shown, with no numbers', () => {
    const deck = demoOverlayModel.deck as NonNullable<typeof demoOverlayModel.deck>;
    const model = {
      ...demoOverlayModel,
      deck: { ...deck, rows: deck.rows.map(({ nextDraw: _, ...row }) => row) },
      drawsUnavailable: 'deck-mismatch' as const,
    };
    render(<Overlay model={model} />);
    const column = screen.getByRole('region', { name: 'My deck' });
    expect(within(column).getByRole('status')).toHaveTextContent('doesn’t match');
    expect(column.textContent).not.toMatch(/%/);
    expect(column).toHaveTextContent('4/4Counterspell'); // the rows stay
  });

  it('keeps every draw chance when the library order is partly known, marked as approximate', () => {
    render(<Overlay model={{ ...demoOverlayModel, orderPartlyKnown: true }} />);
    const column = screen.getByRole('region', { name: 'My deck' });
    expect(within(column).getByRole('status')).toHaveTextContent('odds are approximate (~)');
    const rows = within(column).getAllByRole('listitem');
    const withOdds = rows.filter((r) => /%/.test(r.textContent ?? ''));
    expect(withOdds.length).toBeGreaterThan(0);
    for (const row of withOdds) {
      expect(row.textContent).toMatch(/~\d+(\.\d+)?%/);
      expect(row.textContent).toMatch(/\d+(\.\d+)?% to be your next draw/);
    }
  });

  it('marks opponent cards only revealed so far, in words for assistive tech', () => {
    render(
      <Overlay
        model={{
          ...demoOverlayModel,
          opponentCards: [
            { name: 'Faerie Seer', count: 1 },
            { name: 'Snuff Out', count: 1, revealed: true },
          ],
        }}
      />,
    );
    const [played, revealed] = within(screen.getByRole('region', { name: 'Opponent' })).getAllByRole(
      'listitem',
    );
    expect(played).not.toHaveTextContent('revealed');
    expect(revealed).toHaveTextContent('Snuff Out, revealed');
  });

  it('renders the idle state without columns', () => {
    render(<Overlay model={idleOverlayModel} />);
    expect(screen.getByText('Waiting for a match')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'My deck' })).not.toBeInTheDocument();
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

  it('turns off the confidence-bar animation under prefers-reduced-motion', () => {
    render(<Overlay model={demoOverlayModel} />);
    const bars = panel().querySelectorAll('progress');
    expect(bars.length).toBeGreaterThan(0);
    for (const bar of bars)
      expect(bar.className).toContain('motion-reduce:[&::-webkit-progress-value]:transition-none');
  });
});

describe('<Overlay /> archetype override', () => {
  const options = [
    { id: 'modern-burn', name: 'Burn' },
    { id: 'izzet-prowess', name: 'Izzet Prowess' },
  ];

  it('lets the player correct the estimate and go back to it', async () => {
    const user = userEvent.setup();
    const onOverride = vi.fn();
    const { rerender } = render(
      <Overlay model={{ ...demoOverlayModel, archetypeOptions: options }} onOverrideArchetype={onOverride} />,
    );
    await user.selectOptions(screen.getByLabelText('Set the archetype'), 'Burn');
    expect(onOverride).toHaveBeenLastCalledWith('modern-burn');

    rerender(
      <Overlay
        model={{ ...demoOverlayModel, archetypeOptions: options, archetypeOverride: options[0] as never }}
        onOverrideArchetype={onOverride}
      />,
    );
    const opponent = screen.getByRole('region', { name: 'Opponent' });
    expect(opponent).toHaveTextContent('BurnSet by you');
    expect(opponent).toHaveTextContent('TapLens estimate: Izzet Prowess 72%');
    expect(opponent.querySelector('progress')).toBeNull();
    await user.selectOptions(screen.getByLabelText('Set the archetype'), 'TapLens estimate');
    expect(onOverride).toHaveBeenLastCalledWith(null);
  });

  it('hides the selector without options or without a handler (landing demo)', () => {
    render(<Overlay model={{ ...demoOverlayModel, archetypeOptions: options }} placement="inline" />);
    expect(screen.queryByLabelText('Set the archetype')).not.toBeInTheDocument();
  });
});

describe('<Overlay /> dragging and position', () => {
  const header = () => panel().querySelector('header') as HTMLElement;

  it('drags by the header past a 4px threshold, clamps 8px inside the viewport and reports the drop', () => {
    const onPosition = vi.fn();
    render(<Overlay model={demoOverlayModel} onPositionChange={onPosition} />);
    fireEvent.pointerDown(header(), { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(header(), { pointerId: 1, clientX: 102, clientY: 101 }); // below the threshold
    expect(panel()).not.toHaveAttribute('style');
    fireEvent.pointerMove(header(), { pointerId: 1, clientX: -500, clientY: 160 });
    expect(panel().style.left).toBe('8px'); // clamped to the margin
    expect(panel().style.top).toBe('60px');
    expect(header().className).toContain('cursor-grabbing');
    fireEvent.pointerUp(header(), { pointerId: 1, clientX: -500, clientY: 160 });
    expect(onPosition).toHaveBeenLastCalledWith({ x: 8, y: 60 });
    expect(header().className).toContain('cursor-grab');
    expect(header().className).toContain('select-none');
  });

  it('never starts a drag from a control in the header, and keeps pointer events from the page', () => {
    const onPosition = vi.fn();
    const pageListener = vi.fn();
    render(<Overlay model={demoOverlayModel} onPositionChange={onPosition} />);
    const collapse = screen.getByRole('button', { name: 'Collapse TapLens' });
    fireEvent.pointerDown(collapse, { button: 0, pointerId: 2, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(collapse, { pointerId: 2, clientX: 200, clientY: 200 });
    fireEvent.pointerUp(collapse, { pointerId: 2 });
    expect(onPosition).not.toHaveBeenCalled();
    document.addEventListener('pointerdown', pageListener);
    fireEvent.pointerDown(header(), { button: 0, pointerId: 3, clientX: 10, clientY: 10 });
    expect(pageListener).not.toHaveBeenCalled(); // stopPropagation: the game never sees the drag
    document.removeEventListener('pointerdown', pageListener);
  });

  it('a drag of the pill does not expand it; a plain click still does', () => {
    const onCollapsed = vi.fn();
    render(<Overlay model={demoOverlayModel} defaultCollapsed onCollapsedChange={onCollapsed} />);
    const pill = screen.getByRole('button', { name: 'Open TapLens' });
    expect(pill.className).toContain('touch-none');
    fireEvent.pointerDown(pill, { button: 0, pointerId: 4, clientX: 50, clientY: 50 });
    fireEvent.pointerMove(pill, { pointerId: 4, clientX: 90, clientY: 90 });
    fireEvent.pointerUp(pill, { pointerId: 4, clientX: 90, clientY: 90 });
    fireEvent.click(pill);
    expect(onCollapsed).not.toHaveBeenCalled();
    fireEvent.pointerDown(pill, { button: 0, pointerId: 5, clientX: 90, clientY: 90 });
    fireEvent.pointerUp(pill, { pointerId: 5, clientX: 91, clientY: 90 });
    fireEvent.click(pill);
    expect(onCollapsed).toHaveBeenCalledWith(false);
  });

  it('nudges with the arrow keys (Shift = bigger steps) on the move handle and the pill', async () => {
    const user = userEvent.setup();
    const onPosition = vi.fn();
    const { rerender } = render(
      <Overlay model={demoOverlayModel} position={{ x: 200, y: 200 }} onPositionChange={onPosition} />,
    );
    screen.getByRole('button', { name: 'Move TapLens' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(onPosition).toHaveBeenLastCalledWith({ x: 208, y: 200 });
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}');
    expect(onPosition).toHaveBeenLastCalledWith({ x: 208, y: 160 });
    expect(screen.getByRole('button', { name: 'Move TapLens' })).toHaveAccessibleDescription(/arrow keys/);

    rerender(
      <Overlay
        model={demoOverlayModel}
        collapsed
        position={{ x: 40, y: 40 }}
        onPositionChange={onPosition}
      />,
    );
    screen.getByRole('button', { name: 'Open TapLens' }).focus();
    await user.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}');
    expect(onPosition).toHaveBeenLastCalledWith({ x: 8, y: 40 }); // never past the margin
  });

  it('resets to the bottom-right anchor with the button or a double-click on the header', async () => {
    const user = userEvent.setup();
    const onPosition = vi.fn();
    render(<Overlay model={demoOverlayModel} onPositionChange={onPosition} />);
    expect(screen.queryByRole('button', { name: 'Reset position' })).not.toBeInTheDocument();
    screen.getByRole('button', { name: 'Move TapLens' }).focus();
    await user.keyboard('{ArrowUp}');
    expect(panel()).toHaveAttribute('style');
    await user.click(screen.getByRole('button', { name: 'Reset position' }));
    expect(onPosition).toHaveBeenLastCalledWith(null);
    expect(panel()).not.toHaveAttribute('style');
    expect(panel().className).toContain('right-4 bottom-4');

    await user.keyboard('{ArrowUp}');
    onPosition.mockClear();
    await user.dblClick(header());
    expect(onPosition).toHaveBeenCalledWith(null);
  });

  it('clamps a stored position back into a smaller window (display only)', () => {
    const onPosition = vi.fn();
    render(
      <Overlay model={demoOverlayModel} position={{ x: 5000, y: 5000 }} onPositionChange={onPosition} />,
    );
    const { innerWidth, innerHeight } = window;
    expect(Number.parseInt(panel().style.left, 10)).toBeLessThanOrEqual(innerWidth - 8);
    expect(Number.parseInt(panel().style.top, 10)).toBeLessThanOrEqual(innerHeight - 8);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(onPosition).not.toHaveBeenCalled();
  });

  it('is never draggable inline (landing demo): no handle, no style attribute', () => {
    render(<Overlay model={demoOverlayModel} placement="inline" />);
    expect(screen.queryByRole('button', { name: 'Move TapLens' })).not.toBeInTheDocument();
    fireEvent.pointerDown(header(), { button: 0, pointerId: 9, clientX: 0, clientY: 0 });
    fireEvent.pointerMove(header(), { pointerId: 9, clientX: 300, clientY: 300 });
    expect(panel()).not.toHaveAttribute('style');
  });
});

describe('<Overlay /> sideboard plan (Step 4)', () => {
  it('shows the plan for the estimated matchup and "between games" in the header', () => {
    render(
      <Overlay
        placement="inline"
        model={{
          status: 'in-game',
          gameNumber: 2,
          between: true,
          opponentCards: [{ name: 'Thoughtcast', count: 1 }],
          archetypes: [{ id: 'pauper-affinity', name: 'Affinity', confidence: 0.8 }],
          sideboard: {
            archetype: 'Affinity',
            guide: {
              in: [{ name: 'Gorilla Shaman', count: 2 }],
              out: [{ name: 'Lava Spike', count: 2 }],
              notes: 'Keep Pyroblast on the draw',
            },
            learned: {
              matches: 3,
              in: [{ name: 'Pyroblast', count: 3 }],
              out: [{ name: 'Rift Bolt', count: 3 }],
            },
          },
        }}
      />,
    );
    expect(screen.getByText(/Between games/)).toBeInTheDocument();
    const plan = screen.getByRole('region', { name: 'Sideboard plan vs Affinity' });
    expect(plan).toHaveTextContent('+2Gorilla Shaman');
    expect(plan).toHaveTextContent('−2Lava Spike');
    expect(plan.textContent?.indexOf('Out')).toBeLessThan(plan.textContent?.indexOf('In') ?? 0);
    expect(plan).toHaveTextContent('Keep Pyroblast on the draw');
    expect(plan).toHaveTextContent('Your last swaps vs Affinity');
    expect(plan).toHaveTextContent('Recorded matches: 3');
    expect(plan).toHaveTextContent('+3Pyroblast');
  });

  it('without a guide, shows the swaps learnt from the player’s own matches, and folds away', async () => {
    const user = userEvent.setup();
    render(
      <Overlay
        placement="inline"
        model={{
          status: 'in-game',
          gameNumber: 3,
          between: true,
          opponentCards: [],
          archetypes: [],
          sideboard: {
            archetype: 'Kuldotha Red',
            learned: { matches: 1, in: [], out: [{ name: 'Preordain', count: 2 }] },
          },
        }}
      />,
    );
    const plan = screen.getByRole('region', { name: 'Your last swaps vs Kuldotha Red' });
    expect(plan).toHaveTextContent('−2Preordain');
    expect(plan).not.toHaveTextContent('In');
    await user.click(screen.getByRole('button', { name: 'Your last swaps vs Kuldotha Red' }));
    expect(screen.queryByRole('region', { name: 'Your last swaps vs Kuldotha Red' })).not.toBeInTheDocument();
  });

  it('shows no plan section without a guide (zero clutter)', () => {
    render(
      <Overlay
        placement="inline"
        model={{
          status: 'in-game',
          gameNumber: 1,
          onThePlay: true,
          opponentCards: [],
          archetypes: [],
        }}
      />,
    );
    expect(screen.queryByRole('region', { name: /Sideboard plan/ })).not.toBeInTheDocument();
    expect(screen.getByText(/On the play/)).toBeInTheDocument();
  });
});

describe('<Overlay /> post-match archetype question (Step 5)', () => {
  it('offers the top estimates and a skip, reporting the choice', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onDismiss = vi.fn();
    render(
      <Overlay
        placement="inline"
        onConfirmArchetype={onConfirm}
        onDismissConfirm={onDismiss}
        model={{
          status: 'idle',
          opponentCards: [],
          archetypes: [],
          confirm: {
            options: [
              { id: 'pauper-affinity', name: 'Affinity', confidence: 0.7 },
              { id: 'pauper-familiars', name: 'Familiars', confidence: 0.1 },
            ],
          },
        }}
      />,
    );
    const question = screen.getByRole('region', { name: 'Who was your opponent?' });
    await user.click(screen.getByRole('button', { name: /Affinity/ }));
    expect(onConfirm).toHaveBeenCalledWith('pauper-affinity');
    await user.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onDismiss).toHaveBeenCalled();
    expect(question).toHaveTextContent('70%');
  });
  it('spectator mode: one status notice, each player’s public cards, no deck panel or odds', () => {
    render(
      <Overlay
        model={{
          status: 'in-game',
          gameNumber: 1,
          opponentCards: [],
          archetypes: [],
          spectator: {
            players: [
              { number: 1, cards: [{ name: 'Mountain', count: 2 }] },
              { number: 2, cards: [] },
            ],
          },
        }}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Spectator mode — match won’t be recorded');
    expect(screen.getByRole('region', { name: 'Player 1' })).toHaveTextContent('2×Mountain');
    expect(screen.getByRole('region', { name: 'Player 2' })).toHaveTextContent('No cards seen yet');
    expect(screen.queryByRole('region', { name: 'My deck' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Opponent' })).not.toBeInTheDocument();
    expect(screen.queryByText('Next draw')).not.toBeInTheDocument();
    expect(screen.queryByText(/On the (play|draw)/)).not.toBeInTheDocument();
  });

  it('spectator mode while no game is on screen: the notice instead of the tracking hint, in every language', () => {
    const model = {
      status: 'idle',
      opponentCards: [],
      archetypes: [],
      spectator: { players: [] },
    } as const;
    const { rerender } = render(<Overlay model={model} />);
    expect(screen.getByRole('status')).toHaveTextContent(/Spectator mode/);
    expect(screen.queryByText(/starts tracking/)).not.toBeInTheDocument();
    rerender(<Overlay model={model} locale="it" />);
    expect(screen.getByRole('status')).toHaveTextContent('Modalità spettatore');
  });
});
