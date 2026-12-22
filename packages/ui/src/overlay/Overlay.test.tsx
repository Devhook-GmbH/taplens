import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { demoOverlayModel, idleOverlayModel } from './demo-model';
import { overlayLabels } from './i18n';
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
    expect(deck).toHaveTextContent('47/60'); // library counter
    expect(within(deck).getByText('Carte rimaste nel grimorio: 47 su 60')).toBeInTheDocument();
    const rows = within(deck).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent?.slice(0, r.textContent.indexOf(', ')))).toEqual([
      '3/4Counterspell',
      '2/4Hallowed Fountain',
      '2/3Prismatic Ending',
      '2/3Solitude',
      '1/2Supreme Verdict',
      '0/1Teferi',
    ]);
    expect(rows[5]).toHaveTextContent('0/1Teferi, Time Raveler');
    expect(rows[0]).toHaveTextContent('6%'); // 3 / 47
    expect(rows[0]).toHaveTextContent('3 su 4 rimaste');
    expect(rows[5]).not.toHaveTextContent('%'); // none left: stays in place, without odds
    expect(opponent).toHaveTextContent('Mono-Red Aggro');
    expect(opponent).toHaveTextContent('84%');
    expect(opponent).toHaveTextContent('Modern');
    const seen = within(opponent).getAllByRole('listitem');
    expect(seen[0]).toHaveTextContent('3×Lightning Bolt');
    expect(seen[1]).toHaveTextContent('2×Monastery Swiftspear');
    const marks = within(opponent).getAllByRole('img', {
      name: 'Carta tipica di Mono-Red Aggro, l’archetipo probabile',
    });
    expect(marks).toHaveLength(4);
    // The ◆ explains itself: a native tooltip and an accessible name on the mark, no caption under the list.
    expect(marks[0]).toHaveAttribute('title', 'Carta tipica di Mono-Red Aggro, l’archetipo probabile');
    expect(within(opponent).queryByText(/Carta tipica di/)).toBeNull();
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

  it('labels a list not saved yet, and an exact one', () => {
    const deck = demoOverlayModel.deck as NonNullable<typeof demoOverlayModel.deck>;
    const { name: _, badge: __, ...unnamed } = deck;
    const { rerender } = render(<Overlay model={{ ...demoOverlayModel, deck: unnamed }} />);
    const column = () => screen.getByRole('region', { name: 'My deck' });
    expect(column()).toHaveTextContent('Your deck on the game client');
    rerender(<Overlay model={{ ...demoOverlayModel, deck: { ...deck, badge: { kind: 'exact' } } }} />);
    expect(column()).toHaveTextContent('Exact');
  });

  it('never shows a revision (+X/−Y) during a game: that history lives in the dashboard', () => {
    const deck = demoOverlayModel.deck as NonNullable<typeof demoOverlayModel.deck>;
    const { badge: _, ...unbadged } = deck;
    const { rerender } = render(<Overlay model={demoOverlayModel} />);
    const column = () => screen.getByRole('region', { name: 'My deck' });
    expect(column()).not.toHaveTextContent(/R[eé]v\s*\+\d+\/[−-]\d+/);
    rerender(<Overlay model={{ ...demoOverlayModel, deck: unbadged }} />);
    expect(column()).not.toHaveTextContent(/R[eé]v\s*\+\d+\/[−-]\d+/);
    for (const labels of Object.values(overlayLabels))
      expect(Object.keys(labels).filter((key) => key.startsWith('badgeRevision'))).toEqual([]);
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
    expect(column).toHaveTextContent('3/4Counterspell'); // the rows stay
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

  it('says the chance of a land on the next draw when known, approximate with the odds (ADR-0062)', () => {
    const deck = demoOverlayModel.deck;
    if (!deck) throw new Error('the demo model has a deck');
    const { rerender } = render(
      <Overlay model={{ ...demoOverlayModel, deck: { ...deck, landOdds: 0.4 } }} />,
    );
    const column = () => screen.getByRole('region', { name: 'My deck' });
    expect(within(column()).getByText('Land on the next draw: 40%')).toBeVisible();
    rerender(
      <Overlay model={{ ...demoOverlayModel, orderPartlyKnown: true, deck: { ...deck, landOdds: 0.4 } }} />,
    );
    expect(within(column()).getByText('Land on the next draw: ~40%')).toBeVisible();
    rerender(<Overlay model={demoOverlayModel} />);
    expect(within(column()).queryByText(/Land on the next draw/)).not.toBeInTheDocument();
  });

  it('says the record against this opponent, and their deck last time (ADR-0063)', () => {
    const { rerender } = render(<Overlay model={{ ...demoOverlayModel, headToHead: { record: '2–1' } }} />);
    const column = () => screen.getByRole('region', { name: 'Opponent' });
    expect(within(column()).getByText('Met before: 2–1')).toBeVisible();
    rerender(
      <Overlay model={{ ...demoOverlayModel, headToHead: { record: '2–1', lastArchetype: 'Affinity' } }} />,
    );
    expect(within(column()).getByText('Met before: 2–1 · last time Affinity')).toBeVisible();
    rerender(<Overlay model={demoOverlayModel} />);
    expect(within(column()).queryByText(/Met before/)).not.toBeInTheDocument();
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

  it('keeps cards of earlier games of the match, muted and tagged with their games (ADR-0032)', () => {
    render(
      <Overlay
        model={{
          ...demoOverlayModel,
          gameNumber: 3,
          opponentCards: [
            { name: 'Faerie Seer', count: 1 },
            { name: 'Snuff Out', count: 1, earlier: [1] },
            { name: 'Gush', count: 1, earlier: [1, 2], revealed: true },
          ],
        }}
      />,
    );
    const [now, g1, both] = within(screen.getByRole('region', { name: 'Opponent' })).getAllByRole('listitem');
    expect(now).toHaveTextContent(/^1×Faerie Seer$/);
    expect(g1).toHaveTextContent('Snuff Out, not seen this game, only in game 1G1');
    expect(within(g1 as HTMLElement).getByText('Snuff Out', { exact: false })).toHaveClass('text-ink-300');
    expect(within(g1 as HTMLElement).getByText('G1')).toHaveAttribute('aria-hidden', 'true');
    expect(both).toHaveTextContent('Gush, revealed, not seen this game, only in game 1, 2G1·G2');
    expect(within(both as HTMLElement).getByText('Gush', { exact: false })).toHaveClass('italic');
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
    expect(opponent).toHaveTextContent('TapLens estimate: Mono-Red Aggro 84%');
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
    expect(screen.queryByRole('button', { name: 'Reset position and size' })).not.toBeInTheDocument();
    screen.getByRole('button', { name: 'Move TapLens' }).focus();
    await user.keyboard('{ArrowUp}');
    expect(panel()).toHaveAttribute('style');
    await user.click(screen.getByRole('button', { name: 'Reset position and size' }));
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

describe('<Overlay /> resizing', () => {
  /** jsdom has no layout: the panel measures as a 400×300 box at (100, 100) in a 1024×768 window. */
  const layout = () => {
    const box = { offsetLeft: 100, offsetTop: 100, offsetWidth: 400, offsetHeight: 300 };
    const spies = Object.entries(box).map(([key, value]) =>
      vi.spyOn(HTMLElement.prototype, key as keyof typeof box, 'get').mockReturnValue(value),
    );
    return () => {
      for (const spy of spies) spy.mockRestore();
    };
  };
  const grip = (edges: string) => panel().querySelector(`[data-resize="${edges}"]`) as HTMLElement;
  const drag = (edges: string, dx: number, dy: number, release = true) => {
    const target = grip(edges);
    fireEvent.pointerDown(target, { button: 0, pointerId: 7, clientX: 500, clientY: 400 });
    fireEvent.pointerMove(target, { pointerId: 7, clientX: 500 + dx, clientY: 400 + dy });
    if (release) fireEvent.pointerUp(target, { pointerId: 7, clientX: 500 + dx, clientY: 400 + dy });
  };

  it('has a pointer grip on every edge and corner, hidden from assistive tech, with a resize cursor', () => {
    render(<Overlay model={demoOverlayModel} />);
    for (const edges of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) {
      expect(grip(edges)).toHaveAttribute('aria-hidden', 'true');
      expect(grip(edges).className).toMatch(/cursor-(ns|ew|nesw|nwse)-resize/);
      expect(grip(edges).className).toContain('touch-none'); // touch drags resize, never scroll the page
    }
  });

  it('resizes by a corner or an edge, clamped inside the window, and reports size and place on release', () => {
    const restore = layout();
    const onSize = vi.fn();
    const onPosition = vi.fn();
    render(<Overlay model={demoOverlayModel} onSizeChange={onSize} onPositionChange={onPosition} />);
    drag('se', 100, 50, false);
    expect(panel().style.width).toBe('500px');
    expect(panel().style.height).toBe('350px');
    expect(onSize).not.toHaveBeenCalled(); // only on release
    fireEvent.pointerUp(grip('se'), { pointerId: 7 });
    expect(onSize).toHaveBeenLastCalledWith({ width: 500, height: 350 });
    expect(onPosition).toHaveBeenLastCalledWith({ x: 100, y: 100 });

    drag('nw', -5000, -5000); // west and north edges stop 8 px inside the window
    expect(onPosition).toHaveBeenLastCalledWith({ x: 8, y: 8 });
    expect(onSize).toHaveBeenLastCalledWith({ width: 492, height: 392 });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    restore();
  });

  it('under 240×150 shows a collapse hint; released there, collapses to the pill and reopens at the last usable size', async () => {
    const restore = layout();
    const user = userEvent.setup();
    const onSize = vi.fn();
    const onCollapsed = vi.fn();
    render(
      <Overlay
        model={demoOverlayModel}
        size={{ width: 520, height: 360 }}
        onSizeChange={onSize}
        onCollapsedChange={onCollapsed}
      />,
    );
    expect(panel().style.width).toBe('520px');
    drag('e', -250, 0, false); // 400 − 250 → stops at the 160 px floor
    expect(panel().style.width).toBe('160px');
    expect(screen.getByRole('status')).toHaveTextContent('Release to collapse');
    fireEvent.pointerMove(grip('e'), { pointerId: 7, clientX: 480, clientY: 400 }); // back above it
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    fireEvent.pointerUp(grip('e'), { pointerId: 7 }); // released there: kept, nothing collapses
    expect(onSize).toHaveBeenLastCalledWith({ width: 380, height: 360 }); // an edge: the height is kept
    expect(onCollapsed).not.toHaveBeenCalled();
    onSize.mockClear();
    drag('s', 0, -200); // too short this time: released under the threshold
    expect(onCollapsed).toHaveBeenLastCalledWith(true);
    expect(onSize).not.toHaveBeenCalled(); // the unusable size is never stored
    await user.click(screen.getByRole('button', { name: 'Open TapLens' }));
    expect(panel().style.width).toBe('380px'); // the last usable size, not the one it collapsed at
    expect(panel().style.height).toBe('360px');
    restore();
  });

  it('an edge sets one side only: widening a short panel (idle, 120 px tall) never collapses it', () => {
    const restore = layout();
    const short = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(120);
    const onSize = vi.fn();
    const onCollapsed = vi.fn();
    render(<Overlay model={idleOverlayModel} onSizeChange={onSize} onCollapsedChange={onCollapsed} />);
    drag('e', 100, 40);
    expect(onSize).toHaveBeenLastCalledWith({ width: 500 });
    expect(onCollapsed).not.toHaveBeenCalled();
    expect(panel().style.width).toBe('500px');
    expect(panel().style.height).toBe(''); // still its natural height, which follows the content
    expect(panel().className).toContain('max-h-[calc(100vh-2rem)]');
    short.mockRestore();
    restore();
  });

  it('a stored size alone offers Reset, which restores the default size and corner', async () => {
    const user = userEvent.setup();
    const onSize = vi.fn();
    const onPosition = vi.fn();
    render(
      <Overlay
        model={demoOverlayModel}
        size={{ width: 520, height: 360 }}
        onSizeChange={onSize}
        onPositionChange={onPosition}
      />,
    );
    expect(panel().className).toContain('max-h-[calc(100vh-1rem)]'); // the drawn height, 8 px margins
    await user.click(screen.getByRole('button', { name: 'Reset position and size' }));
    expect(onSize).toHaveBeenLastCalledWith(null);
    expect(onPosition).toHaveBeenLastCalledWith(null);
    expect(panel()).not.toHaveAttribute('style');
  });

  it('stacks the two columns in one under 460 px (container query), side by side above', () => {
    render(<Overlay model={demoOverlayModel} />);
    const columns = screen.getByRole('region', { name: 'My deck' }).parentElement as HTMLElement;
    expect(columns.className).toContain('@min-[460px]:grid-cols-2');
    expect(columns.className).not.toMatch(/(^| )grid-cols-2/);
  });

  it('inline: no grips', () => {
    render(<Overlay model={demoOverlayModel} placement="inline" />);
    expect(panel().querySelector('[data-resize]')).toBeNull();
  });

  it('contained (landing demo): resizes and moves clamped inside its positioned parent, not the window', () => {
    const restore = layout();
    // The landing frame: a 600×450 box, smaller than the 1024×768 window (the test DOM has no layout).
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
      configurable: true,
      get: () => ({ clientWidth: 600, clientHeight: 450 }),
    });
    const header = () => panel().querySelector('header') as HTMLElement;
    const onSize = vi.fn();
    const onPosition = vi.fn();
    render(
      <Overlay
        model={demoOverlayModel}
        placement="contained"
        onSizeChange={onSize}
        onPositionChange={onPosition}
      />,
    );
    expect(panel().className).toContain('absolute');
    expect(panel().className).not.toMatch(/(^| )fixed( |$)/);
    expect(panel().className).toContain('max-h-[calc(100%-2rem)]'); // percentages of the parent box
    drag('se', 5000, 5000); // the south-east corner stops 8 px inside the parent: 592 × 442
    expect(onSize).toHaveBeenLastCalledWith({ width: 492, height: 342 });
    expect(onPosition).toHaveBeenLastCalledWith({ x: 100, y: 100 });
    expect(panel().className).toContain('max-w-[calc(100%-1rem)]'); // the drawn size, 8 px margins

    fireEvent.pointerDown(header(), { button: 0, pointerId: 8, clientX: 200, clientY: 150 });
    fireEvent.pointerMove(header(), { pointerId: 8, clientX: 2200, clientY: 2150 });
    fireEvent.pointerUp(header(), { pointerId: 8, clientX: 2200, clientY: 2150 });
    // The (mocked) 400×300 layout box parks 8 px from the parent's far edges: 600 − 400 − 8, 450 − 300 − 8.
    expect(onPosition).toHaveBeenLastCalledWith({ x: 192, y: 142 });
    Reflect.deleteProperty(HTMLElement.prototype, 'offsetParent');
    restore();
  });
});

describe('<Overlay /> header logo', () => {
  it('opens the dashboard on click, once on a double-click, never after a drag; it still moves the overlay', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const onPosition = vi.fn();
    render(
      <Overlay
        model={demoOverlayModel}
        position={{ x: 200, y: 200 }}
        onPositionChange={onPosition}
        onOpenDashboard={onOpen}
      />,
    );
    const logo = screen.getByRole('button', { name: 'Open your TapLens dashboard' });
    expect(logo).toHaveAttribute('title', 'Open your TapLens dashboard'); // tooltip
    expect(logo).toHaveAccessibleDescription(/arrow keys/); // still the move handle
    await user.click(logo);
    expect(onOpen).toHaveBeenCalledTimes(1);
    await user.dblClick(logo);
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onPosition).not.toHaveBeenCalledWith(null); // a double-click on it is not a reset

    fireEvent.pointerDown(logo, { button: 0, pointerId: 8, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(logo, { pointerId: 8, clientX: 80, clientY: 60 });
    fireEvent.pointerUp(logo, { pointerId: 8, clientX: 80, clientY: 60 });
    fireEvent.click(logo);
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onPosition).toHaveBeenCalled(); // the drag moved it

    logo.focus();
    await user.keyboard('{Enter}');
    expect(onOpen).toHaveBeenCalledTimes(3);
    await user.keyboard('{ArrowLeft}');
    expect(onPosition).toHaveBeenLastCalledWith(expect.objectContaining({ y: expect.any(Number) }));
  });

  it('opens on a first click the browser counts as a double-click (pill, then logo, in quick succession)', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    render(<Overlay model={demoOverlayModel} defaultCollapsed onOpenDashboard={onOpen} />);
    // Anchored top-left, the logo opens right under the pointer that clicked the pill.
    await user.click(screen.getByRole('button', { name: 'Open TapLens' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open your TapLens dashboard' }), { detail: 2 });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('a press on it is captured by the logo itself, so the browser sends the click to it (not the header)', () => {
    const capture = vi.spyOn(HTMLElement.prototype, 'setPointerCapture').mockImplementation(() => undefined);
    render(<Overlay model={demoOverlayModel} onOpenDashboard={() => undefined} />);
    const logo = screen.getByRole('button', { name: 'Open your TapLens dashboard' });
    fireEvent.pointerDown(logo, { button: 0, pointerId: 3, clientX: 10, clientY: 10 });
    expect(capture.mock.contexts).toEqual([logo]);
    fireEvent.pointerUp(logo, { pointerId: 3 });
    capture.mockClear();
    fireEvent.pointerDown(panel().querySelector('header p') as HTMLElement, { button: 0, pointerId: 4 });
    expect(capture.mock.contexts).toEqual([panel().querySelector('header')]); // elsewhere: the header
    capture.mockRestore();
  });

  it('in every language', () => {
    const names = { it: 'Apri la tua dashboard TapLens', de: 'Dein TapLens-Dashboard öffnen' } as const;
    for (const [locale, name] of Object.entries(names)) {
      const { unmount } = render(
        <Overlay model={demoOverlayModel} locale={locale as 'it' | 'de'} onOpenDashboard={() => undefined} />,
      );
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
      unmount();
    }
  });

  it('without a dashboard (landing demo, tests) it is only the move handle', () => {
    render(<Overlay model={demoOverlayModel} />);
    expect(screen.getByRole('button', { name: 'Move TapLens' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /dashboard/ })).not.toBeInTheDocument();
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
    const plan = screen.getByRole('region', { name: 'Sideboard plan vs Kuldotha Red' });
    expect(plan).toHaveTextContent('Your last swaps vs Kuldotha Red');
    expect(plan).toHaveTextContent('−2Preordain');
    expect(plan).not.toHaveTextContent('In');
    expect(plan).not.toHaveTextContent('No saved plan');
    await user.click(screen.getByRole('button', { name: 'Sideboard plan vs Kuldotha Red' }));
    expect(screen.queryByRole('region', { name: 'Sideboard plan vs Kuldotha Red' })).not.toBeInTheDocument();
  });

  it('between games with an unsure archetype: says how to get the plan, never alongside a plan (ADR-0040)', () => {
    const { sideboard: _plan, ...unsure } = demoOverlayModel;
    const { rerender } = render(
      <Overlay model={{ ...unsure, between: true, pickArchetype: true }} placement="inline" />,
    );
    expect(panel()).toHaveTextContent('Pick the archetype to see your plan.');
    rerender(
      <Overlay
        model={{
          ...unsure,
          between: true,
          pickArchetype: true,
          sideboard: { archetype: 'Elves', empty: true },
        }}
        placement="inline"
      />,
    );
    expect(panel()).not.toHaveTextContent('Pick the archetype to see your plan');
    expect(screen.getByRole('region', { name: 'Sideboard plan vs Elves' })).toBeInTheDocument();
  });

  it('between games without any saved plan: says so, and how this match’s swaps show up (ADR-0032)', () => {
    const between = {
      status: 'in-game' as const,
      gameNumber: 2,
      between: true,
      opponentCards: [],
      archetypes: [],
    };
    const { rerender } = render(
      <Overlay placement="inline" model={{ ...between, sideboard: { archetype: 'Elves', empty: true } }} />,
    );
    const plan = screen.getByRole('region', { name: 'Sideboard plan vs Elves' });
    expect(plan).toHaveTextContent(
      'No saved plan vs Elves yet — swaps here are saved automatically.Your swaps appear here as soon as you confirm them in the game client.',
    );
    // Confirmed in the game client: the swaps of this match, right away.
    rerender(
      <Overlay
        placement="inline"
        model={{
          ...between,
          sideboard: {
            archetype: 'Elves',
            empty: true,
            thisMatch: {
              game: 2,
              in: [{ name: 'Pyroblast', count: 2 }],
              out: [{ name: 'Counterspell', count: 2 }],
            },
          },
        }}
      />,
    );
    const live = screen.getByRole('region', { name: 'Sideboard plan vs Elves' });
    expect(live).toHaveTextContent('This match · game 2');
    expect(live).toHaveTextContent('−2Counterspell');
    expect(live).toHaveTextContent('+2Pyroblast');
    expect(live).toHaveTextContent('No saved plan vs Elves yet');
    expect(live).not.toHaveTextContent('as soon as you confirm');
  });

  it('shows this match’s earlier swaps first, then the guide and past swaps; a kept deck says so', () => {
    render(
      <Overlay
        placement="inline"
        locale="it"
        model={{
          status: 'in-game',
          gameNumber: 3,
          between: true,
          opponentCards: [],
          archetypes: [],
          sideboard: {
            archetype: 'Elves',
            thisMatch: { game: 2, in: [], out: [] },
            learned: { matches: 2, in: [{ name: 'Pyroblast', count: 1 }], out: [] },
          },
        }}
      />,
    );
    const plan = screen.getByRole('region', { name: 'Piano di sideboard contro Elves' });
    expect(plan.textContent).toMatch(
      /^Questo match · game 2Nessun cambio: il mazzo del game 1\.I tuoi ultimi cambi/,
    );
    expect(plan).not.toHaveTextContent('Ancora nessun piano');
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

  it('without estimates, asks with a labelled picker of the format: a pick answers at once (ADR-0040)', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <Overlay
        placement="inline"
        locale="it"
        onConfirmArchetype={onConfirm}
        model={{
          status: 'idle',
          opponentCards: [],
          archetypes: [],
          confirm: {
            options: [],
            more: [
              { id: 'pauper-affinity', name: 'Affinity' },
              { id: 'pauper-familiars', name: 'Familiars' },
            ],
          },
        }}
      />,
    );
    const question = screen.getByRole('region', { name: 'Contro quale archetipo hai giocato?' });
    const picker = within(question).getByRole('combobox', { name: "Imposta l'archetipo" });
    expect(picker).toHaveValue('');
    await user.selectOptions(picker, 'pauper-familiars');
    expect(onConfirm).toHaveBeenCalledWith('pauper-familiars');
    expect(
      within(question)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([expect.stringMatching(/^Altro/), 'Salta']);
  });

  it('asks nothing when there is neither an estimate nor a picker', () => {
    render(
      <Overlay
        placement="inline"
        model={{ status: 'idle', opponentCards: [], archetypes: [], confirm: { options: [] } }}
      />,
    );
    expect(screen.queryByRole('region', { name: 'Who was your opponent?' })).not.toBeInTheDocument();
  });

  it('confirms the saved answer with a check, in every language, and keeps focus on it (ADR-0035)', () => {
    const model = (id: string, name: string) => ({
      status: 'idle' as const,
      opponentCards: [],
      archetypes: [],
      confirmed: { id, name },
    });
    const { rerender } = render(<Overlay placement="inline" model={model('pauper-affinity', 'Affinity')} />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Saved: Affinity');
    expect(status).toHaveFocus(); // the answer clicked is gone: focus stays in the overlay
    expect(status.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByText('TapLens starts tracking as soon as a game begins.')).not.toBeInTheDocument();
    for (const [locale, text] of [
      ['en', 'Saved: Other'],
      ['it', 'Salvato: Altro'],
      ['de', 'Gespeichert: Anderes'],
      ['es', 'Guardado: Otro'],
      ['fr', 'Enregistré : Autre'],
    ] as const) {
      rerender(<Overlay placement="inline" locale={locale} model={model('other', '')} />);
      expect(screen.getByRole('status')).toHaveTextContent(text);
    }
  });

  it('always offers "Other" as the last choice, for an off-meta deck, in every language (ADR-0033)', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const model = {
      status: 'idle' as const,
      opponentCards: [],
      archetypes: [],
      confirm: { options: [{ id: 'pauper-affinity', name: 'Affinity', confidence: 0.7 }] },
    };
    const { rerender } = render(<Overlay placement="inline" onConfirmArchetype={onConfirm} model={model} />);
    const question = screen.getByRole('region', { name: 'Who was your opponent?' });
    const choices = within(question)
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(choices).toEqual(['Affinity70%', 'OtherOff-meta or not listed', 'Skip']);
    await user.click(within(question).getByRole('button', { name: /^Other/ }));
    expect(onConfirm).toHaveBeenCalledWith('other');
    for (const [locale, other] of [
      ['it', 'Altro'],
      ['de', 'Anderes'],
      ['es', 'Otro'],
      ['fr', 'Autre'],
    ] as const) {
      rerender(<Overlay placement="inline" locale={locale} onConfirmArchetype={onConfirm} model={model} />);
      expect(screen.getByRole('button', { name: new RegExp(`^${other}`) })).toBeInTheDocument();
    }
  });
  it('lets the player name an unlisted deck, prefilled when the commander is known (ADR-0045, ADR-0046)', async () => {
    const user = userEvent.setup();
    const onName = vi.fn();
    const model = {
      status: 'idle' as const,
      opponentCards: [],
      archetypes: [],
      confirm: {
        options: [],
        more: [{ id: 'commander-edgar-markov', name: 'Edgar Markov' }],
        suggestedName: 'Tasigur',
      },
    };
    const { rerender } = render(<Overlay placement="inline" onNameArchetype={onName} model={model} />);
    const field = screen.getByRole('textbox', { name: 'Or name this deck' });
    expect(field).toHaveValue('Tasigur');
    expect(field).toHaveAttribute('maxlength', '60');
    await user.clear(field);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onName).not.toHaveBeenCalled(); // nothing typed: nothing to save
    await user.type(field, 'Sultai Delirium{Enter}');
    expect(onName).toHaveBeenCalledWith('Sultai Delirium');
    rerender(<Overlay placement="inline" locale="de" onNameArchetype={onName} model={model} />);
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeInTheDocument();
    rerender(<Overlay placement="inline" model={model} />); // no handler: no field
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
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
