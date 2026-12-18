import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { LanguagePreference } from '../../lib/i18n';
import { seedCatalogue } from '../../lib/metagame/seed';
import type { GameStore, OwnDeckStore, SpectatorStore } from '../../lib/tracking/endstep-tracking';
import {
  type CataloguePort,
  type CollapsedPreference,
  type CustomArchetypePort,
  OverlayApp,
  type PositionPreference,
  type SizePreference,
} from './OverlayApp';

const MATCH_ID = '00000000-0000-4000-8000-00000000aa01';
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
  it('an odd game state skips the failing step and is reported, never the inert icon', async () => {
    const onError = vi.fn();
    const broken = {
      matchId: MATCH_ID,
      gameNumber: 1,
      onThePlay: true,
      phase: 'playing',
      opponentCards: ['Counterspell'],
      format: 'premodern',
      ownCards: null, // not what the tracker sends: every step that reads it throws
    } as unknown as GameStore['current'];
    render(
      <OverlayApp
        game={gameStore(broken).store}
        catalogue={catalogue}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
        onError={onError}
      />,
    );
    expect(await screen.findByText('Waiting for a match')).toBeInTheDocument();
    await waitFor(() => expect(onError).toHaveBeenCalledWith('scope', expect.any(TypeError)));
    expect(onError).toHaveBeenCalledWith('view-model', expect.any(TypeError));
  });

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
      matchId: MATCH_ID,
      gameNumber: 2,
      onThePlay: false,
      phase: 'playing',
      ownCards: [],
      opponentCards: ['Goblin Guide', 'Lava Spike'],
    });
    expect(await screen.findByText('Goblin Guide')).toBeInTheDocument();
    game.push(null);
    expect(await screen.findByText('Waiting for a match')).toBeInTheDocument();
  });

  it('between games, looks up the guide for a confident estimate and shows the plan', async () => {
    const game = gameStore({
      matchId: MATCH_ID,
      gameNumber: 2,
      onThePlay: true,
      phase: 'between',
      ownCards: [],
      opponentCards: ['Goblin Guide', 'Lava Spike', 'Rift Bolt'],
    });
    const suggest = vi.fn(async ({ opponentArchetypeId }: { opponentArchetypeId: string }) => ({
      guide:
        opponentArchetypeId === 'modern-burn'
          ? {
              id: '00000000-0000-4000-8000-000000000001',
              deckId: '00000000-0000-4000-8000-000000000002',
              opponentArchetypeId: 'modern-burn',
              plan: { in: [{ name: 'Kor Firewalker', count: 2 }], out: [{ name: 'Opt', count: 2 }] },
              notes: '',
              updatedAt: '2026-12-13T22:00:00.000Z',
            }
          : null,
      learned: {
        matches: 2,
        at: '2026-12-12T10:00:00.000Z',
        in: [{ name: 'Timely Reinforcements', count: 1, matches: 2 }],
        out: [],
      },
    }));
    render(
      <OverlayApp
        game={game.store}
        catalogue={catalogue}
        sideboard={{ suggest }}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    const plan = await screen.findByRole('region', { name: 'Sideboard plan vs Burn' });
    expect(plan).toHaveTextContent('+2Kor Firewalker');
    expect(plan).toHaveTextContent('Recorded matches: 2');
    expect(plan).toHaveTextContent('+1Timely Reinforcements');
    expect(suggest).toHaveBeenCalledWith({ deckId: null, opponentArchetypeId: 'modern-burn' });
  });

  it('asks again when the player comes back to the game tab: a plan edited in the dashboard shows (ADR-0036)', async () => {
    const game = gameStore({
      matchId: MATCH_ID,
      gameNumber: 2,
      onThePlay: true,
      phase: 'between',
      ownCards: [],
      opponentCards: ['Goblin Guide', 'Lava Spike', 'Rift Bolt'],
    });
    const guide = (count: number) => ({
      id: '00000000-0000-4000-8000-000000000001',
      deckId: '00000000-0000-4000-8000-000000000002',
      opponentArchetypeId: 'modern-burn',
      plan: { in: [{ name: 'Kor Firewalker', count }], out: [{ name: 'Opt', count }] },
      notes: '',
      updatedAt: '2026-12-13T22:00:00.000Z',
    });
    const suggest = vi
      .fn()
      .mockResolvedValueOnce({ guide: guide(2), learned: null })
      .mockResolvedValue({ guide: guide(3), learned: null });
    render(
      <OverlayApp
        game={game.store}
        catalogue={catalogue}
        sideboard={{ suggest }}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    const plan = await screen.findByRole('region', { name: 'Sideboard plan vs Burn' });
    expect(plan).toHaveTextContent('+2Kor Firewalker');
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(suggest).toHaveBeenCalledTimes(1); // leaving the tab asks nothing
    visibility.mockReturnValue('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    // The old plan stays on screen until the new one arrives (no flash of "no plan").
    expect(screen.getByRole('region', { name: 'Sideboard plan vs Burn' })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Sideboard plan vs Burn' })).toHaveTextContent(
        '+3Kor Firewalker',
      ),
    );
    expect(suggest).toHaveBeenCalledTimes(2);
  });

  it('first time against an archetype: an empty plan between games, then this match’s swaps (ADR-0032)', async () => {
    const between = {
      matchId: MATCH_ID,
      gameNumber: 2,
      onThePlay: true,
      phase: 'between' as const,
      ownCards: [],
      opponentCards: ['Goblin Guide', 'Lava Spike', 'Rift Bolt'],
    };
    const game = gameStore(between);
    const suggest = vi.fn(async () => ({ guide: null, learned: null }));
    render(
      <OverlayApp
        game={game.store}
        catalogue={catalogue}
        sideboard={{ suggest }}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    const plan = await screen.findByRole('region', { name: 'Sideboard plan vs Burn' });
    expect(plan).toHaveTextContent('No saved plan vs Burn yet — swaps here are saved automatically.');
    expect(plan).toHaveTextContent('as soon as you confirm them');
    game.push({
      ...between,
      swaps: { game: 2, in: [{ name: 'Kor Firewalker', count: 2 }], out: [{ name: 'Opt', count: 2 }] },
    });
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Sideboard plan vs Burn' })).toHaveTextContent(
        'This match · game 2',
      ),
    );
    expect(screen.getByRole('region', { name: 'Sideboard plan vs Burn' })).toHaveTextContent(
      '+2Kor Firewalker',
    );
  });

  it('never looks up a plan in game 1 or for an unsure estimate, and survives a failing lookup', async () => {
    const active = vi.fn(async (_: { deckId: string | null; opponentArchetypeId: string }) => ({
      guide: null,
      learned: null,
    }));
    const game = gameStore({
      matchId: MATCH_ID,
      gameNumber: 1,
      onThePlay: true,
      phase: 'playing',
      ownCards: [],
      opponentCards: ['Goblin Guide', 'Lava Spike'],
    });
    render(
      <OverlayApp
        game={game.store}
        catalogue={catalogue}
        sideboard={{ suggest: active }}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    await screen.findByText('Goblin Guide');
    game.push({
      matchId: MATCH_ID,
      gameNumber: 2,
      onThePlay: true,
      phase: 'between',
      ownCards: [],
      opponentCards: ['Island'],
    });
    await screen.findByText(/Between games/);
    expect(active).not.toHaveBeenCalled();
    active.mockRejectedValueOnce(new Error('background restarting'));
    game.push({
      matchId: MATCH_ID,
      gameNumber: 2,
      onThePlay: true,
      phase: 'between',
      ownCards: [],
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

  /** A post-match question store the test drives, and the overlay around it (collapsed by default). */
  const postMatch = (
    opts: {
      confirm?: (id: string) => Promise<boolean>;
      language?: string;
      custom?: CustomArchetypePort;
    } = {},
  ) => {
    type Pending = {
      matchId: string;
      opponentCards: string[];
      format?: 'modern' | 'commander';
      commanders?: string[];
    } | null;
    let current: Pending = null;
    const listeners = new Set<(v: Pending) => void>();
    const store = {
      get current() {
        return current;
      },
      subscribe: (cb: (v: Pending) => void) => {
        listeners.add(cb);
        cb(current);
        return () => listeners.delete(cb);
      },
    };
    const push = (next: Pending) =>
      act(() => {
        current = next;
        for (const cb of listeners) cb(next);
      });
    // Like the real tracking: answering closes the question at once, the save resolves after.
    const confirm = vi.fn((id: string) => {
      push(null);
      return opts.confirm?.(id) ?? Promise.resolve(true);
    });
    const collapsedPreference = preference({ getValue: vi.fn(async () => true) });
    render(
      <OverlayApp
        game={gameStore().store}
        catalogue={catalogue}
        confirmation={{ store, confirm, dismiss: vi.fn() }}
        {...(opts.custom ? { customArchetypes: opts.custom } : {})}
        language={languagePort(opts.language).port}
        languages={['en-US']}
        preference={collapsedPreference}
      />,
    );
    return { push, confirm, collapsedPreference };
  };
  /** The player's own deck names, kept in memory like the background keeps them in storage. */
  const customPort = (initial: Array<{ id: string; name: string; format: string }> = []) => {
    const list = [...initial];
    const port = {
      list: vi.fn(async () => [...list]),
      add: vi.fn(async (name: string, format: string) => {
        const named = { id: `custom:${format}:n${list.length + 1}0000`, name: name.trim(), format };
        list.push(named);
        return named;
      }),
    };
    return port;
  };

  it('names an unlisted deck after a match: saved on the device, confirmed, offered next time (ADR-0045)', async () => {
    const user = userEvent.setup();
    const custom = customPort();
    const { push, confirm } = postMatch({ custom });
    await screen.findByRole('button', { name: 'Open TapLens' });
    push({ matchId: 'm1', opponentCards: ['Mountain'], format: 'modern' });
    const question = await screen.findByRole('region', { name: 'Who was your opponent?' });
    await user.type(within(question).getByRole('textbox', { name: 'Or name this deck' }), '  Jund Lands ');
    await user.click(within(question).getByRole('button', { name: 'Save' }));
    expect(custom.add).toHaveBeenCalledWith('  Jund Lands ', 'modern', 'm1');
    expect(confirm).toHaveBeenCalledWith('custom:modern:n10000');
    expect(await screen.findByRole('status')).toHaveTextContent('Saved: Jund Lands');
    // The next match of that format offers it in the picker.
    push({ matchId: 'm2', opponentCards: ['Mountain'], format: 'modern' });
    const next = await screen.findByRole('region', { name: 'Who was your opponent?' });
    const picker = within(next).getByRole('combobox', { name: 'Set the archetype' });
    expect(within(picker).getByRole('option', { name: 'Jund Lands' })).toBeInTheDocument();
  });

  it('an empty name, or one the background refuses, confirms nothing', async () => {
    const user = userEvent.setup();
    const custom = { list: vi.fn(async () => []), add: vi.fn(async () => null) };
    const { push, confirm } = postMatch({ custom });
    await screen.findByRole('button', { name: 'Open TapLens' });
    push({ matchId: 'm1', opponentCards: ['Mountain'], format: 'modern' });
    const question = await screen.findByRole('region', { name: 'Who was your opponent?' });
    await user.click(within(question).getByRole('button', { name: 'Save' }));
    expect(custom.add).not.toHaveBeenCalled();
    await user.type(within(question).getByRole('textbox', { name: 'Or name this deck' }), 'Something{Enter}');
    await waitFor(() => expect(custom.add).toHaveBeenCalledWith('Something', 'modern', 'm1'));
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByRole('region', { name: 'Who was your opponent?' })).toBeInTheDocument();
  });

  it('an unlisted commander prefills the deck name with the commander (ADR-0046)', async () => {
    const user = userEvent.setup();
    const custom = customPort();
    const { push, confirm } = postMatch({ custom });
    await screen.findByRole('button', { name: 'Open TapLens' });
    const commanders = ['Tasigur, the Golden Fang'];
    push({ matchId: 'm1', opponentCards: commanders, format: 'commander', commanders });
    const question = await screen.findByRole('region', { name: 'Who was your opponent?' });
    expect(within(question).getByRole('textbox', { name: 'Or name this deck' })).toHaveValue(
      'Tasigur, the Golden Fang',
    );
    await user.click(within(question).getByRole('button', { name: 'Save' }));
    expect(custom.add).toHaveBeenCalledWith('Tasigur, the Golden Fang', 'commander', 'm1');
    expect(confirm).toHaveBeenCalledWith('custom:commander:n10000');
  });

  it('the in-game opponent picker offers the player’s own names of the format', async () => {
    const user = userEvent.setup();
    const custom = customPort([{ id: 'custom:modern:abc123', name: 'Jund Lands', format: 'modern' }]);
    render(
      <OverlayApp
        game={
          gameStore({
            matchId: MATCH_ID,
            gameNumber: 1,
            onThePlay: true,
            phase: 'playing',
            opponentCards: ['Mountain'],
            format: 'modern',
            ownCards: [],
          }).store
        }
        catalogue={catalogue}
        customArchetypes={custom}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    const picker = await screen.findByRole('combobox', { name: 'Set the archetype' });
    await waitFor(() =>
      expect(within(picker).getByRole('option', { name: 'Jund Lands' })).toBeInTheDocument(),
    );
    await user.selectOptions(picker, 'custom:modern:abc123');
    expect(screen.getByText('Set by you')).toBeInTheDocument();
    expect(screen.getAllByText('Jund Lands').length).toBeGreaterThan(1);
  });
  it('"Other…" in game names an unlisted deck and sets it as this match’s archetype (ADR-0055)', async () => {
    const user = userEvent.setup();
    const custom = customPort();
    const choose = vi.fn();
    const store = { current: null, subscribe: () => () => undefined };
    render(
      <OverlayApp
        game={
          gameStore({
            matchId: MATCH_ID,
            gameNumber: 1,
            onThePlay: true,
            phase: 'playing',
            opponentCards: ['Mountain'],
            format: 'modern',
            ownCards: [],
          }).store
        }
        catalogue={catalogue}
        customArchetypes={custom}
        confirmation={{ store, confirm: vi.fn(), dismiss: vi.fn(), choose }}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    const picker = await screen.findByRole('combobox', { name: 'Set the archetype' });
    await user.selectOptions(picker, 'Other…');
    // Escape gives the picker back, nothing saved.
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('textbox', { name: 'Deck name' })).not.toBeInTheDocument();
    await user.selectOptions(picker, 'Other…');
    const field = screen.getByRole('textbox', { name: 'Deck name' });
    expect(field).toHaveFocus();
    await user.type(field, 'Wildfire Ramp{Enter}');
    expect(custom.add).toHaveBeenCalledWith('Wildfire Ramp', 'modern', undefined);
    await waitFor(() => expect(choose).toHaveBeenCalledWith('custom:modern:n10000'));
    expect(screen.getByText('Set by you')).toBeInTheDocument();
    expect(picker).toHaveValue('custom:modern:n10000');
    expect(within(picker).getByRole('option', { name: 'Wildfire Ramp' })).toBeInTheDocument();
  });

  it('"Other…" is offered even when the catalogue lists nothing for the format', async () => {
    render(
      <OverlayApp
        game={
          gameStore({
            matchId: MATCH_ID,
            gameNumber: 1,
            onThePlay: true,
            phase: 'playing',
            opponentCards: ['Mountain'],
            format: 'modern',
            ownCards: [],
          }).store
        }
        catalogue={{ load: async () => ({ ...(await catalogue.load()), formats: {} }) }}
        customArchetypes={customPort()}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    const picker = await screen.findByRole('combobox', { name: 'Set the archetype' });
    expect(within(picker).getByRole('option', { name: 'Other…' })).toBeInTheDocument();
  });

  const flush = () => act(async () => undefined);

  it('opens a collapsed overlay for the post-match question, confirms the answer, then folds it back (ADR-0033, ADR-0035)', async () => {
    const user = userEvent.setup();
    const { push, confirm, collapsedPreference } = postMatch();
    await screen.findByRole('button', { name: 'Open TapLens' });

    // The match is over: the question opens the overlay by itself, the saved preference untouched.
    push({ matchId: 'm1', opponentCards: ['Goblin Guide', 'Lava Spike'], format: 'modern' });
    const question = await screen.findByRole('region', { name: 'Who was your opponent?' });
    expect(within(question).getAllByRole('button').at(-2)).toHaveTextContent('Other');
    const burn = within(question).getByRole('button', { name: /^Burn/ });

    vi.useFakeTimers();
    try {
      fireEvent.click(burn);
      expect(confirm).toHaveBeenCalledWith('modern-burn');
      await flush();
      // Answered: the question gives way to a short confirmation, the overlay still open.
      expect(screen.queryByRole('region', { name: 'Who was your opponent?' })).not.toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('Saved: Burn');
      act(() => vi.advanceTimersByTime(1299));
      expect(screen.getByRole('status')).toHaveTextContent('Saved: Burn');
      // Then it folds back as the player left it.
      act(() => vi.advanceTimersByTime(1));
      expect(screen.getByRole('button', { name: 'Open TapLens' })).toBeInTheDocument();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
    expect(collapsedPreference.setValue).not.toHaveBeenCalled();

    // Opened again for the next match; the player collapses it themselves: their choice stays.
    push({ matchId: 'm2', opponentCards: ['Goblin Guide'], format: 'modern' });
    await screen.findByRole('region', { name: 'Who was your opponent?' });
    await user.click(screen.getByRole('button', { name: 'Collapse TapLens' }));
    expect(collapsedPreference.setValue).toHaveBeenLastCalledWith(true);
    push(null);
    expect(screen.getByRole('button', { name: 'Open TapLens' })).toBeInTheDocument();
  });

  it('opens for the post-match question even when no card was recognised: any archetype of the format can be picked', async () => {
    const { push, confirm } = postMatch();
    await screen.findByRole('button', { name: 'Open TapLens' });
    push({ matchId: 'm1', opponentCards: ['Mountain'], format: 'modern' });
    const question = await screen.findByRole('region', { name: 'Who was your opponent?' });
    // No estimate to offer: the picker, "Other" and "Skip".
    expect(
      within(question)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([expect.stringMatching(/^Other/), 'Skip']);
    const picker = within(question).getByRole('combobox', { name: 'Set the archetype' });
    expect(within(picker).queryByRole('option', { name: /·/ })).not.toBeInTheDocument(); // one format
    await userEvent.selectOptions(picker, 'modern-burn');
    expect(confirm).toHaveBeenCalledWith('modern-burn');
    expect(await screen.findByRole('status')).toHaveTextContent('Saved: Burn');
  });

  it('the picker under the estimates offers only the archetypes not already listed', async () => {
    const { push } = postMatch();
    await screen.findByRole('button', { name: 'Open TapLens' });
    push({ matchId: 'm1', opponentCards: ['Goblin Guide', 'Lava Spike'], format: 'modern' });
    const question = await screen.findByRole('region', { name: 'Who was your opponent?' });
    const picker = within(question).getByRole('combobox', { name: 'Set the archetype' });
    expect(within(picker).queryByRole('option', { name: 'Burn' })).not.toBeInTheDocument();
    expect(within(question).getByRole('button', { name: /^Burn/ })).toBeInTheDocument();
  });

  it('asks nothing after a match without a catalogue: nothing to choose from', async () => {
    const store = {
      current: { matchId: 'm1', opponentCards: ['Goblin Guide'] },
      subscribe(cb: (v: { matchId: string; opponentCards: string[] }) => void) {
        cb(this.current);
        return () => undefined;
      },
    };
    render(
      <OverlayApp
        game={gameStore().store}
        confirmation={{ store, confirm: vi.fn(), dismiss: vi.fn() }}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference({ getValue: vi.fn(async () => true) })}
      />,
    );
    expect(await screen.findByRole('button', { name: 'Open TapLens' })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole('button', { name: 'Open TapLens' })).toBeInTheDocument();
  });

  it('confirms "Other" in the player’s language', async () => {
    const user = userEvent.setup();
    const { push, confirm } = postMatch({ language: 'it' });
    await screen.findByRole('button', { name: 'Apri TapLens' });
    push({ matchId: 'm1', opponentCards: ['Goblin Guide'], format: 'modern' });
    const question = await screen.findByRole('region', { name: 'Contro quale archetipo hai giocato?' });
    await user.click(within(question).getByRole('button', { name: /^Altro/ }));
    expect(confirm).toHaveBeenCalledWith('other');
    expect(await screen.findByRole('status')).toHaveTextContent('Salvato: Altro');
  });

  it('collapsing by hand during the confirmation folds it at once, and the notice does not come back', async () => {
    const user = userEvent.setup();
    const { push, collapsedPreference } = postMatch();
    await screen.findByRole('button', { name: 'Open TapLens' });
    push({ matchId: 'm1', opponentCards: ['Goblin Guide', 'Lava Spike'], format: 'modern' });
    await user.click(await screen.findByRole('button', { name: /^Burn/ }));
    expect(await screen.findByRole('status')).toHaveTextContent('Saved: Burn');
    await user.keyboard('{Escape}'); // Esc, like the collapse button, wins over the timer
    expect(screen.getByRole('button', { name: 'Open TapLens' })).toBeInTheDocument();
    expect(collapsedPreference.setValue).toHaveBeenLastCalledWith(true);
    await user.click(screen.getByRole('button', { name: 'Open TapLens' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText(/starts tracking as soon as a game begins/)).toBeInTheDocument();
  });

  it('a save that fails withdraws the notice: never "Saved" for an answer that was not', async () => {
    const user = userEvent.setup();
    const { push } = postMatch({ confirm: async () => false });
    await screen.findByRole('button', { name: 'Open TapLens' });
    push({ matchId: 'm1', opponentCards: ['Goblin Guide', 'Lava Spike'], format: 'modern' });
    await user.click(await screen.findByRole('button', { name: /^Burn/ }));
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
    expect(await screen.findByRole('button', { name: 'Open TapLens' })).toBeInTheDocument();
  });
  it('estimates nothing without a catalogue, or when it cannot be loaded, and still tracks', async () => {
    for (const port of [undefined, { load: async () => Promise.reject(new Error('gone')) }]) {
      const game = gameStore({
        matchId: MATCH_ID,
        gameNumber: 1,
        onThePlay: true,
        phase: 'playing',
        ownCards: [],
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

  it('shows the player’s deck one card per row, follows the deck store, and lists cards seen without one', async () => {
    let push: ((value: OwnDeckStore['current']) => void) | undefined;
    let current: OwnDeckStore['current'] = {
      source: 'client',
      deckId: '00000000-0000-4000-8000-000000000002',
      name: 'Mono Red',
      format: 'pauper',
      badge: { kind: 'synced' },
      mainboard: [
        { name: 'Lightning Bolt', count: 4 },
        { name: 'Mountain', count: 16 },
      ],
    };
    const deck: OwnDeckStore = {
      get current() {
        return current;
      },
      subscribe(cb) {
        push = cb;
        cb(current);
        return () => undefined;
      },
    };
    const game = gameStore({
      matchId: MATCH_ID,
      gameNumber: 1,
      onThePlay: true,
      phase: 'playing',
      ownCards: [{ name: 'Lightning Bolt', count: 1 }],
      opponentCards: [],
    });
    render(
      <OverlayApp
        game={game.store}
        deck={deck}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    const column = await screen.findByRole('region', { name: 'My deck' });
    expect(column).toHaveTextContent('Mono Red');
    expect(column).toHaveTextContent('Synced');
    expect(column).toHaveTextContent('19/20'); // library counter from the cards seen
    expect(column).toHaveTextContent('3/4Lightning Bolt');
    act(() => {
      current = null;
      push?.(null);
    });
    await waitFor(() => expect(column).toHaveTextContent('Drawn and played'));
    expect(column).toHaveTextContent('1×Lightning Bolt');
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
    await user.click(screen.getByRole('button', { name: 'Reset position and size' }));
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

  it('restores the size the player drew, ignores a corrupt or unusable value and persists resizes', async () => {
    const user = userEvent.setup();
    const port = (value: unknown): SizePreference => ({
      getValue: vi.fn(async () => value),
      setValue: vi.fn(async () => undefined),
      watch: vi.fn(() => () => undefined),
    });
    const good = port({ width: 480, height: 320 });
    const { unmount } = render(
      <OverlayApp
        game={detector()}
        size={good}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    const panel = await screen.findByRole('region', { name: 'TapLens' });
    expect(panel.style.width).toBe('480px');
    expect(panel.style.height).toBe('320px');
    // jsdom has no layout: the box measures 0 px, so a drag starts from the 160×96 floor.
    const resize = (edges: string, dx: number, dy: number) => {
      const grip = screen
        .getByRole('region', { name: 'TapLens' })
        .querySelector(`[data-resize="${edges}"]`) as HTMLElement;
      fireEvent.pointerDown(grip, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
      fireEvent.pointerMove(grip, { pointerId: 1, clientX: dx, clientY: dy });
      fireEvent.pointerUp(grip, { pointerId: 1 });
    };
    resize('e', 400, 0); // an edge: the stored height is kept
    expect(good.setValue).toHaveBeenLastCalledWith({ width: 400, height: 320 });
    vi.mocked(good.setValue).mockClear();
    resize('s', 0, 20); // 96 px tall: too small, so it collapses instead
    expect(good.setValue).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Open TapLens' }));
    expect(screen.getByRole('region', { name: 'TapLens' }).style.width).toBe('400px');
    expect(screen.getByRole('region', { name: 'TapLens' }).style.height).toBe('320px');
    await user.click(screen.getByRole('button', { name: 'Reset position and size' }));
    expect(good.setValue).toHaveBeenLastCalledWith(null);
    unmount();

    for (const bad of [
      port({ width: 'evil', height: 300 }),
      port({ width: 90, height: 60 }),
      { ...port(null), getValue: async () => Promise.reject(new Error('x')) },
    ]) {
      const view = render(
        <OverlayApp
          game={detector()}
          size={bad}
          language={languagePort().port}
          languages={['en-US']}
          preference={preference()}
        />,
      );
      expect(await screen.findByRole('region', { name: 'TapLens' })).not.toHaveAttribute('style');
      view.unmount();
    }
  });

  it('the header logo opens the dashboard through the given opener', async () => {
    const user = userEvent.setup();
    const onOpenDashboard = vi.fn();
    render(
      <OverlayApp
        game={detector()}
        onOpenDashboard={onOpenDashboard}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    await user.click(await screen.findByRole('button', { name: 'Open your TapLens dashboard' }));
    expect(onOpenDashboard).toHaveBeenCalledTimes(1);
  });

  it("the player's archetype correction drives the guide, is kept with the match, comes first after it and resets next match", async () => {
    const user = userEvent.setup();
    const game = gameStore({
      matchId: MATCH_ID,
      gameNumber: 2,
      onThePlay: true,
      phase: 'between',
      ownCards: [],
      opponentCards: ['Island'],
      format: 'modern',
    });
    const active = vi.fn(async (_: { deckId: string | null; opponentArchetypeId: string }) => ({
      guide: null,
      learned: null,
    }));
    const choose = vi.fn();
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
        sideboard={{ suggest: active }}
        confirmation={{ store, confirm: vi.fn(), dismiss: vi.fn(), choose }}
        language={languagePort().port}
        languages={['en-US']}
        preference={preference()}
      />,
    );
    const select = await screen.findByLabelText('Set the archetype');
    expect(active).not.toHaveBeenCalled(); // one Island: no confident estimate
    await user.selectOptions(select, 'Burn');
    await waitFor(() =>
      expect(active).toHaveBeenCalledWith({ deckId: null, opponentArchetypeId: 'modern-burn' }),
    );
    expect(screen.getByRole('region', { name: 'Opponent' })).toHaveTextContent('Set by you');
    expect(choose).toHaveBeenLastCalledWith('modern-burn'); // kept with the match (ADR-0030)

    // Match over: the question offers the player's choice first.
    game.push(null);
    pendingValue = { matchId: 'm1', opponentCards: ['Island'] };
    act(() => notify?.(pendingValue));
    const first = (await screen.findAllByRole('button', { name: /Set by you/ }))[0];
    expect(first).toHaveTextContent('Burn');

    // Next match: the correction is gone.
    pendingValue = null;
    act(() => notify?.(null));
    game.push({
      matchId: MATCH_ID,
      gameNumber: 1,
      onThePlay: true,
      phase: 'playing',
      ownCards: [],
      opponentCards: [],
      format: 'modern',
    });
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
    const deckStore: OwnDeckStore = {
      current: {
        source: 'active',
        deckId: null,
        name: 'Mono Red',
        mainboard: [{ name: 'Mountain', count: 20 }],
      },
      subscribe: (cb) => {
        cb(deckStore.current);
        return () => undefined;
      },
    };
    render(
      <OverlayApp
        game={detector()}
        spectator={spectator}
        catalogue={catalogue}
        deck={deckStore}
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

  describe('between games with a plan (ADR-0037)', () => {
    const between = {
      matchId: MATCH_ID,
      gameNumber: 2,
      onThePlay: true,
      phase: 'between' as const,
      ownCards: [],
      opponentCards: ['Goblin Guide', 'Lava Spike', 'Rift Bolt'],
      format: 'modern' as const,
    };
    const guide = {
      id: '00000000-0000-4000-8000-0000000000aa',
      deckId: '00000000-0000-4000-8000-000000000002',
      opponentArchetypeId: 'modern-burn',
      plan: { in: [{ name: 'Kor Firewalker', count: 3 }], out: [{ name: 'Opt', count: 3 }] },
      notes: 'Keep a hand with lifegain.',
      updatedAt: '2026-12-13T22:00:00.000Z',
    };
    const deckStore: OwnDeckStore = {
      current: {
        source: 'client',
        deckId: '00000000-0000-4000-8000-000000000002',
        name: 'UW Control',
        format: 'modern',
        badge: { kind: 'synced' },
        mainboard: [{ name: 'Opt', count: 4 }],
      },
      subscribe(cb) {
        cb(this.current);
        return () => undefined;
      },
    };

    it('opens a collapsed overlay on the plan, with its notes, and folds it back when the next game starts', async () => {
      const game = gameStore(between);
      const collapsed = preference({ getValue: vi.fn(async () => true) });
      render(
        <OverlayApp
          game={game.store}
          catalogue={catalogue}
          deck={deckStore}
          sideboard={{ suggest: vi.fn(async () => ({ guide, learned: null })) }}
          language={languagePort().port}
          languages={['en-US']}
          preference={collapsed}
        />,
      );
      const plan = await screen.findByRole('region', { name: 'Sideboard plan vs Burn' });
      expect(plan).toHaveTextContent('Your guide');
      expect(plan).toHaveTextContent('+3Kor Firewalker');
      expect(plan).toHaveTextContent('Notes');
      expect(plan).toHaveTextContent('Keep a hand with lifegain.');
      expect(collapsed.setValue).not.toHaveBeenCalled(); // the saved preference is untouched
      game.push({ ...between, phase: 'playing' });
      expect(await screen.findByRole('button', { name: 'Open TapLens' })).toBeInTheDocument();
    });

    it('never opens by itself during a game, even with remembered swaps', async () => {
      const learned = {
        matches: 2,
        at: '2026-12-12T10:00:00.000Z',
        in: [{ name: 'Kor Firewalker', count: 2, matches: 2 }],
        out: [],
      };
      render(
        <OverlayApp
          game={gameStore({ ...between, phase: 'playing' }).store}
          catalogue={catalogue}
          sideboard={{ suggest: vi.fn(async () => ({ guide: null, learned })) }}
          language={languagePort().port}
          languages={['en-US']}
          preference={preference({ getValue: vi.fn(async () => true) })}
        />,
      );
      expect(await screen.findByRole('button', { name: 'Open TapLens' })).toBeInTheDocument();
      await new Promise((r) => setTimeout(r, 20));
      expect(screen.getByRole('button', { name: 'Open TapLens' })).toBeInTheDocument();
    });

    it('opens a collapsed overlay between games without a saved plan, then folds back when the next game starts (ADR-0040)', async () => {
      const game = gameStore(between);
      const collapsed = preference({ getValue: vi.fn(async () => true) });
      render(
        <OverlayApp
          game={game.store}
          catalogue={catalogue}
          sideboard={{ suggest: vi.fn(async () => ({ guide: null, learned: null })) }}
          language={languagePort().port}
          languages={['en-US']}
          preference={collapsed}
        />,
      );
      const plan = await screen.findByRole('region', { name: 'Sideboard plan vs Burn' });
      expect(plan).toHaveTextContent('No saved plan vs Burn yet');
      expect(collapsed.setValue).not.toHaveBeenCalled();
      game.push({ ...between, phase: 'playing' });
      expect(await screen.findByRole('button', { name: 'Open TapLens' })).toBeInTheDocument();
      // Game 2 over, sideboarding again for game 3: it opens again.
      game.push({ ...between, gameNumber: 3 });
      expect(await screen.findByRole('region', { name: 'Sideboard plan vs Burn' })).toBeInTheDocument();
    });

    it('opens between games for an unsure estimate too, says how to get the plan, and shows it once set', async () => {
      const suggest = vi.fn(async () => ({ guide, learned: null }));
      const game = gameStore({ ...between, opponentCards: ['Mountain', 'Lightning Bolt'] });
      render(
        <OverlayApp
          game={game.store}
          catalogue={catalogue}
          deck={deckStore}
          sideboard={{ suggest }}
          language={languagePort().port}
          languages={['en-US']}
          preference={preference({ getValue: vi.fn(async () => true) })}
        />,
      );
      expect(await screen.findByText(/Pick the archetype to see your plan/)).toBeInTheDocument();
      expect(suggest).not.toHaveBeenCalled();
      await userEvent.selectOptions(
        screen.getByRole('combobox', { name: 'Set the archetype' }),
        'modern-burn',
      );
      const plan = await screen.findByRole('region', { name: 'Sideboard plan vs Burn' });
      expect(plan).toHaveTextContent('+3Kor Firewalker');
      expect(screen.queryByText(/Pick the archetype to see your plan/)).not.toBeInTheDocument();
    });

    it('opens between games even without a sideboard port, and toggling by hand keeps the player’s choice', async () => {
      const user = userEvent.setup();
      const game = gameStore(between);
      const collapsed = preference({ getValue: vi.fn(async () => true) });
      render(
        <OverlayApp
          game={game.store}
          catalogue={catalogue}
          language={languagePort().port}
          languages={['en-US']}
          preference={collapsed}
        />,
      );
      await user.click(await screen.findByRole('button', { name: 'Collapse TapLens' }));
      expect(collapsed.setValue).toHaveBeenLastCalledWith(true);
      // Collapsed by hand while sideboarding: it stays so for the rest of this break.
      game.push({ ...between, swaps: { game: 2, in: [], out: [] } });
      expect(screen.getByRole('button', { name: 'Open TapLens' })).toBeInTheDocument();
      expect(screen.queryByText(/Pick the archetype to see your plan/)).not.toBeInTheDocument();
    });

    it('reports a confirmed sideboarding once for its matchup, never a kept deck', async () => {
      const observe = vi.fn(async () => undefined);
      const game = gameStore(between);
      render(
        <OverlayApp
          game={game.store}
          catalogue={catalogue}
          deck={deckStore}
          sideboard={{ suggest: vi.fn(async () => ({ guide: null, learned: null })), observe }}
          language={languagePort().port}
          languages={['en-US']}
          preference={preference()}
        />,
      );
      await screen.findByRole('region', { name: 'Sideboard plan vs Burn' });
      game.push({ ...between, swaps: { game: 2, in: [], out: [] } });
      const swaps = { game: 2, in: [{ name: 'Kor Firewalker', count: 2 }], out: [{ name: 'Opt', count: 2 }] };
      game.push({ ...between, swaps });
      game.push({ ...between, swaps: { ...swaps } }); // the same choice again: not reported twice
      await waitFor(() => expect(observe).toHaveBeenCalledTimes(1));
      expect(observe).toHaveBeenCalledWith({
        matchId: MATCH_ID,
        deckId: '00000000-0000-4000-8000-000000000002',
        format: 'modern',
        opponentArchetypeId: 'modern-burn',
        game: 2,
        in: swaps.in,
        out: swaps.out,
      });
    });
  });
});
