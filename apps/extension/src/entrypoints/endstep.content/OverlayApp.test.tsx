import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { LanguagePreference } from '../../lib/i18n';
import { seedCatalogue } from '../../lib/metagame/seed';
import type { GameStore } from '../../lib/tracking/endstep-tracking';
import { type CataloguePort, type CollapsedPreference, OverlayApp } from './OverlayApp';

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
});
