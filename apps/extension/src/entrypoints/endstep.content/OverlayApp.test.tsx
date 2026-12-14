import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { LanguagePreference } from '../../lib/i18n';
import { seedCatalogue } from '../../lib/metagame/seed';
import type { GameStore, SpectatorStore } from '../../lib/tracking/endstep-tracking';
import {
  type CataloguePort,
  type CollapsedPreference,
  OverlayApp,
  type PositionPreference,
} from './OverlayApp';

const catalogue: CataloguePort = { load: async () => seedCatalogue };

const languagePort = (initial = 'auto') => {
  let listener: ((value: string) => void) | undefined;
  const port: LanguagePreference = {
    getValue: async () => initial,
    setValue: async () => undefined,
    watch: (callback) => {
      listener = callback;
      return () => undefined;
    },
  };
  return { port, emit: (value: string) => listener?.(value) };
};

const preference = (overrides: Partial<CollapsedPreference> = {}): CollapsedPreference => ({
  getValue: vi.fn(async () => false),
  setValue: vi.fn(async () => undefined),
  watch: vi.fn(() => () => undefined),
  ...overrides,
});

/** A GameStore fake: the overlay only reads `current` and subscribes. */
const gameStore = (initial: GameStore['current'] = null) => {
  let listener: ((game: GameStore['current']) => void) | undefined;
  let current = initial;
  const store: GameStore = {
    get current() {
      return current;
    },
    subscribe(cb) {
      listener = cb;
      cb(current);
      return () => undefined;
    },
  };
  return {
    store,
    push: (next: GameStore['current']) =>
      act(() => {
        current = next;
        listener?.(next);
      }),
  };
};
const detector = () => gameStore().store;

describe('<OverlayApp />', () => {
  it('restores the persisted collapsed state', async () => {
    render(
      <OverlayApp
        game={detector()}
        catalogue={catalogue}
        language={languagePort().port}
        languages={['en-US']}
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
    render(
      <OverlayApp game={detector()} language={languagePort().port} languages={['en-US']} preference={pref} />,
    );
    expect(await screen.findByText('Waiting for a match')).toBeInTheDocument();
  });

  it('still collapses (in memory) when persisting the preference fails', async () => {
    const user = userEvent.setup();
    const pref = preference({ setValue: vi.fn(() => Promise.reject(new Error('QuotaExceededError'))) });
    render(
      <OverlayApp
        game={detector()}
        catalogue={catalogue}
        language={languagePort('it').port}
        languages={['en-US']}
        preference={pref}
      />,
    );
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
    render(
      <OverlayApp game={detector()} language={languagePort().port} languages={['en-US']} preference={pref} />,
    );
    await screen.findByText('Waiting for a match');
    push(true);
    expect(await screen.findByRole('button', { name: 'Open TapLens' })).toBeInTheDocument();
  });

  it('wears the shared theme and repaints live when it changes in the dashboard (no reload)', async () => {
    const theme = languagePort('light'); // same string-port shape as the theme preference
    const { container } = render(
      <OverlayApp
        game={detector()}
        preference={preference()}
        language={languagePort().port}
        languages={['en-US']}
        theme={theme.port}
      />,
    );
    await screen.findByText('Waiting for a match');
    const scope = () => container.querySelector('[data-theme]');
    await waitFor(() => expect(scope()).toHaveAttribute('data-theme', 'light'));
    act(() => theme.emit('endstep'));
    expect(scope()).toHaveAttribute('data-theme', 'endstep');
    act(() => theme.emit('neon')); // unknown value: the default palette, never a broken overlay
    expect(scope()).toHaveAttribute('data-theme', 'dark');
  });

  it('is dark without a theme preference', async () => {
    const { container } = render(
      <OverlayApp
        game={detector()}
        preference={preference()}
        language={languagePort().port}
        languages={['en-US']}
      />,
    );
    await screen.findByText('Waiting for a match');
    expect(container.querySelector('[data-theme]')).toHaveAttribute('data-theme', 'dark');
  });

  it('follows the shared language preference and switches instantly when it changes', async () => {
    const lang = languagePort('auto');
    render(
      <OverlayApp game={detector()} preference={preference()} language={lang.port} languages={['de-DE']} />,
    );
    expect(await screen.findByText('Warte auf ein Match')).toBeInTheDocument();
    act(() => lang.emit('fr'));
    expect(await screen.findByText('En attente d’un match')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réduire TapLens' })).toBeInTheDocument();
    expect(screen.queryByText('Warte auf ein Match')).not.toBeInTheDocument();
  });

  it('renders the game in progress from the adapter and returns to idle between games', async () => {
    const game = gameStore();
    render(
      <OverlayApp
        game={game.store}
        catalogue={catalogue}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    await screen.findByText('Waiting for a match');
    game.push({
      gameNumber: 2,
      onThePlay: false,
      phase: 'playing',
      opponentCards: ['Goblin Guide', 'Lava Spike'],
    });
    expect(await screen.findByText('Goblin Guide')).toBeInTheDocument();
    game.push(null);
    expect(await screen.findByText('Waiting for a match')).toBeInTheDocument();
  });

  it('between games, looks up the guide for a confident estimate and shows the plan', async () => {
    const game = gameStore({
      gameNumber: 2,
      onThePlay: true,
      phase: 'between',
      opponentCards: ['Goblin Guide', 'Lava Spike', 'Rift Bolt'],
    });
    const active = vi.fn(async (archetypeId: string) =>
      archetypeId === 'modern-burn'
        ? {
            id: '00000000-0000-4000-8000-000000000001',
            deckId: '00000000-0000-4000-8000-000000000002',
            opponentArchetypeId: 'modern-burn',
            plan: { in: [{ name: 'Kor Firewalker', count: 2 }], out: [{ name: 'Opt', count: 2 }] },
            notes: '',
            updatedAt: '2026-12-13T22:00:00.000Z',
          }
        : null,
    );
    render(
      <OverlayApp
        game={game.store}
        catalogue={catalogue}
        guides={{ active }}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    expect(await screen.findByRole('region', { name: 'Sideboard plan vs Burn' })).toHaveTextContent(
      '+2 Kor Firewalker',
    );
    expect(active).toHaveBeenCalledWith('modern-burn');
  });

  it('never looks up a guide in game 1 or for an unsure estimate, and survives a failing lookup', async () => {
    const active = vi.fn(async () => null);
    const game = gameStore({
      gameNumber: 1,
      onThePlay: true,
      phase: 'playing',
      opponentCards: ['Goblin Guide', 'Lava Spike'],
    });
    render(
      <OverlayApp
        game={game.store}
        catalogue={catalogue}
        guides={{ active }}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    await screen.findByText('Goblin Guide');
    game.push({ gameNumber: 2, onThePlay: true, phase: 'between', opponentCards: ['Island'] });
    await screen.findByText(/Between games/);
    expect(active).not.toHaveBeenCalled();
    active.mockRejectedValueOnce(new Error('background restarting'));
    game.push({
      gameNumber: 2,
      onThePlay: true,
      phase: 'between',
      opponentCards: ['Goblin Guide', 'Lava Spike', 'Rift Bolt'],
    });
    await waitFor(() => expect(active).toHaveBeenCalled());
    expect(screen.queryByRole('region', { name: /Sideboard plan/ })).not.toBeInTheDocument();
  });

  it('after a match asks for the opponent archetype from the cards seen and forwards the answer', async () => {
    const user = userEvent.setup();
    const pending = gameStore() as unknown as { store: GameStore };
    let current: { matchId: string; opponentCards: string[] } | null = {
      matchId: 'm1',
      opponentCards: ['Goblin Guide', 'Lava Spike'],
    };
    const confirm = vi.fn();
    const dismiss = vi.fn();
    const store = {
      get current() {
        return current;
      },
      subscribe: (cb: (v: typeof current) => void) => {
        cb(current);
        return () => undefined;
      },
    };
    render(
      <OverlayApp
        game={pending.store}
        catalogue={catalogue}
        confirmation={{ store, confirm, dismiss }}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    await user.click(await screen.findByRole('button', { name: /^Burn/ }));
    expect(confirm).toHaveBeenCalledWith('modern-burn');
    await user.click(screen.getByRole('button', { name: 'Skip' }));
    expect(dismiss).toHaveBeenCalled();
    current = null;
  });

  it('estimates nothing without a catalogue, or when it cannot be loaded, and still tracks', async () => {
    for (const port of [undefined, { load: async () => Promise.reject(new Error('gone')) }]) {
      const game = gameStore({
        gameNumber: 1,
        onThePlay: true,
        phase: 'playing',
        opponentCards: ['Goblin Guide'],
      });
      const { unmount } = render(
        <OverlayApp
          game={game.store}
          {...(port ? { catalogue: port } : {})}
          language={languagePort().port}
          languages={['en-US']}
          preference={preference()}
        />,
      );
      expect(await screen.findByText('Goblin Guide')).toBeInTheDocument();
      expect(screen.queryByText(/^Burn/)).not.toBeInTheDocument();
      unmount();
    }
  });

  it('shows the active deck name and refreshes it when the player switches decks', async () => {
    let name = 'Mono Red';
    let changed: (() => void) | undefined;
    const deck = {
      active: vi.fn(async () => ({ name, size: 60 })),
      onChange: (callback: () => void) => {
        changed = callback;
        return () => undefined;
      },
    };
    render(
      <OverlayApp
        game={gameStore({ gameNumber: 1, onThePlay: true, phase: 'playing', opponentCards: [] }).store}
        deck={deck}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    const column = await screen.findByRole('region', { name: 'My deck' });
    await waitFor(() => expect(column).toHaveTextContent('Mono Red'));
    name = 'Izzet Control';
    await act(async () => changed?.());
    await waitFor(() => expect(column).toHaveTextContent('Izzet Control'));
    deck.active.mockRejectedValueOnce(new Error('background restarting'));
    await act(async () => changed?.());
    await waitFor(() => expect(column).toHaveTextContent('No deck selected'));
  });

  it('restores the dragged position, ignores a corrupt value and persists moves', async () => {
    const user = userEvent.setup();
    const port = (value: unknown): PositionPreference => ({
      getValue: vi.fn(async () => value),
      setValue: vi.fn(async () => undefined),
      watch: vi.fn(() => () => undefined),
    });
    const good = port({ x: 120, y: 90 });
    const { unmount } = render(
      <OverlayApp
        game={detector()}
        position={good}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    const panel = await screen.findByRole('region', { name: 'TapLens' });
    expect(panel.style.left).toBe('120px');
    screen.getByRole('button', { name: 'Move TapLens' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(good.setValue).toHaveBeenLastCalledWith({ x: 120, y: 98 });
    await user.click(screen.getByRole('button', { name: 'Reset position' }));
    expect(good.setValue).toHaveBeenLastCalledWith(null);
    unmount();

    for (const bad of [
      port({ x: 'evil' }),
      { ...port(null), getValue: async () => Promise.reject(new Error('x')) },
    ]) {
      const view = render(
        <OverlayApp
          game={detector()}
          position={bad}
          language={languagePort().port}
          languages={['en-US']}
          preference={preference()}
        />,
      );
      expect(await screen.findByRole('region', { name: 'TapLens' })).not.toHaveAttribute('style');
      view.unmount();
    }
  });

  it("the player's archetype correction drives the guide, comes first after the match and resets next match", async () => {
    const user = userEvent.setup();
    const game = gameStore({
      gameNumber: 2,
      onThePlay: true,
      phase: 'between',
      opponentCards: ['Island'],
      format: 'modern',
    });
    const active = vi.fn(async () => null);
    let pendingValue: { matchId: string; opponentCards: string[] } | null = null;
    let notify: ((v: typeof pendingValue) => void) | undefined;
    const store = {
      get current() {
        return pendingValue;
      },
      subscribe: (cb: (v: typeof pendingValue) => void) => {
        notify = cb;
        cb(pendingValue);
        return () => undefined;
      },
    };
    render(
      <OverlayApp
        game={game.store}
        catalogue={catalogue}
        guides={{ active }}
        confirmation={{ store, confirm: vi.fn(), dismiss: vi.fn() }}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    const select = await screen.findByLabelText('Set the archetype');
    expect(active).not.toHaveBeenCalled(); // one Island: no confident estimate
    await user.selectOptions(select, 'Burn');
    await waitFor(() => expect(active).toHaveBeenCalledWith('modern-burn'));
    expect(screen.getByRole('region', { name: 'Opponent' })).toHaveTextContent('Set by you');

    // Match over: the question offers the player's choice first.
    game.push(null);
    pendingValue = { matchId: 'm1', opponentCards: ['Island'] };
    act(() => notify?.(pendingValue));
    const first = (await screen.findAllByRole('button', { name: /Set by you/ }))[0];
    expect(first).toHaveTextContent('Burn');

    // Next match: the correction is gone.
    pendingValue = null;
    act(() => notify?.(null));
    game.push({ gameNumber: 1, onThePlay: true, phase: 'playing', opponentCards: [], format: 'modern' });
    expect(((await screen.findByLabelText('Set the archetype')) as HTMLSelectElement).value).toBe('');
  });
  it('spectator mode wins over everything else: notice and public cards, no deck, odds or question', async () => {
    let push: ((value: SpectatorStore['current']) => void) | undefined;
    let current: SpectatorStore['current'] = { gameNumber: 1, phase: 'playing', seats: [] };
    const spectator: SpectatorStore = {
      get current() {
        return current;
      },
      subscribe(cb) {
        push = cb;
        cb(current);
        return () => undefined;
      },
    };
    const deckActive = vi.fn(async () => ({ name: 'Mono Red', size: 60 }));
    render(
      <OverlayApp
        game={detector()}
        spectator={spectator}
        catalogue={catalogue}
        deck={{ active: deckActive }}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    expect(await screen.findByText('Spectator mode — match won’t be recorded')).toBeInTheDocument();
    act(() => {
      current = { gameNumber: 1, phase: 'playing', seats: [{ seat: '0', cards: ['Mountain'] }] };
      push?.(current);
    });
    expect(screen.getByRole('region', { name: 'Player 1' })).toHaveTextContent('Mountain');
    expect(screen.queryByText('Mono Red')).not.toBeInTheDocument();
    expect(screen.queryByText('Next draw')).not.toBeInTheDocument();
    act(() => {
      current = null; // left the watched game
      push?.(current);
    });
    expect(screen.queryByText(/Spectator mode/)).not.toBeInTheDocument();
    expect(screen.getByText('Waiting for a match')).toBeInTheDocument();
  });
});
