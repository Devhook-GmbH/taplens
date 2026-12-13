import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { LanguagePreference } from '../../lib/i18n';
import type { GameStore } from '../../lib/tracking/endstep-tracking';
import { type CollapsedPreference, OverlayApp } from './OverlayApp';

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
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    await screen.findByText('Waiting for a match');
    game.push({ gameNumber: 2, onThePlay: false, opponentCards: ['Goblin Guide', 'Lava Spike'] });
    expect(await screen.findByText('Goblin Guide')).toBeInTheDocument();
    game.push(null);
    expect(await screen.findByText('Waiting for a match')).toBeInTheDocument();
  });
});
