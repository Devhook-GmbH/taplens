import type { Deck, Match } from '@taplens/shared';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BugReportApi } from '../../components/BugReport';
import { pickOption } from '../../components/test-utils';
import type { LanguagePreference } from '../../lib/i18n';
import type { ThemePort } from '../../lib/theme';
import { Dashboard, type DashboardApi } from './Dashboard';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const revision = '00000000-0000-4000-8000-0000000000ee';
const deck: Deck = {
  id: id(90),
  name: 'Mono Red',
  format: 'pauper',
  mainboard: [{ name: 'Lightning Bolt', count: 4 }],
  sideboard: [],
  revisions: [
    {
      id: revision,
      added: [{ name: 'Fireblast', count: 2 }],
      removed: [],
      createdAt: '2026-12-05T00:00:00.000Z',
    },
  ],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const match = (n: number, overrides: Partial<Match> = {}): Match => ({
  id: id(n),
  startedAt: `2026-12-${String(n).padStart(2, '0')}T20:00:00.000Z`,
  format: 'pauper',
  deckId: deck.id,
  games: [
    { number: 1, onThePlay: true, result: 'win', opponentCardsSeen: ['Counterspell'] },
    { number: 2, onThePlay: false, result: 'win', opponentCardsSeen: [] },
  ],
  result: 'win',
  ...overrides,
});
const language: LanguagePreference = {
  getValue: async () => 'en',
  setValue: async () => undefined,
  watch: () => () => undefined,
};

const about = {
  version: '0.3.0',
  siteUrl: 'https://site.example.test',
  companyName: 'Example Company S.r.l.',
  companyUrl: 'https://company.example.test',
};

const themePort = (
  initial = 'dark',
): ThemePort & { setValue: ReturnType<typeof vi.fn>; emit: (value: string) => void } => {
  let listener: ((value: string) => void) | undefined;
  return {
    getValue: vi.fn(async () => initial),
    setValue: vi.fn(async () => undefined),
    watch: vi.fn((callback: (value: string) => void) => {
      listener = callback;
      return () => undefined;
    }),
    emit: (value) => listener?.(value),
  };
};

const LISTING = 'https://store.example.test/detail/taplens';

const setup = (
  matches: Match[] = [match(1), match(2, { result: 'loss', format: 'modern', deckId: undefined as never })],
  {
    failFirstLoad = false,
    view = '',
    theme = themePort(),
    lang = language,
    update,
    custom,
    bugReport,
  }: {
    failFirstLoad?: boolean;
    view?: string;
    theme?: ReturnType<typeof themePort>;
    lang?: LanguagePreference;
    update?: { version: string; url: string };
    custom?: Array<{ id: string; name: string; format: string }>;
    bugReport?: BugReportApi;
  } = {},
) => {
  if (view) history.replaceState(null, '', `#${view}`);
  let failNext = failFirstLoad;
  let stored = [...matches].map((m) => {
    const copy = { ...m };
    if (copy.deckId === undefined) delete copy.deckId;
    return copy;
  });
  let decks = [deck];
  let names = custom ?? [];
  const api: DashboardApi = {
    listMatches: vi.fn(async () => {
      if (failNext) {
        failNext = false;
        throw new Error('background restarting');
      }
      return stored;
    }),
    listDecks: vi.fn(async () => decks),
    importDeck: vi.fn(async ({ name }) => {
      const created = { ...deck, id: id(91), name, revisions: [] };
      decks = [...decks, created];
      return { ok: true, deck: created } as const;
    }),
    deleteMatch: vi.fn(async (matchId: string) => {
      stored = stored.filter((m) => m.id !== matchId);
    }),
    assignDeck: vi.fn(async ({ ids, deckId }: { ids: string[]; deckId: string }) => {
      stored = stored.map((m) => (ids.includes(m.id) && !m.deckId ? { ...m, deckId } : m));
      return ids.length;
    }),
    exportBackup: vi.fn(
      async () =>
        ({
          app: 'taplens',
          version: 2,
          exportedAt: '2026-12-13T22:00:00.000Z',
          matches: stored,
          decks: [deck],
          guides: [],
          customArchetypes: [],
          activeDeckId: '',
        }) as const,
    ),
    listMatchups: vi.fn(async () => ({ faced: [], plans: [] })),
    saveGuide: vi.fn(async () => ({ ok: false, reason: 'no-deck' }) as const),
    deleteGuide: vi.fn(async () => undefined),
    importGuides: vi.fn(async (input: { guides: readonly unknown[] }) => ({
      ok: true as const,
      saved: input.guides.length,
    })),
    setMatchFormat: vi.fn(async () => undefined),
    setMatchDeck: vi.fn(async () => undefined),
    setMatchNote: vi.fn(async ({ id: matchId, note }: { id: string; note: string }) => {
      stored = stored.map((m) => {
        if (m.id !== matchId) return m;
        const { note: _old, ...rest } = m;
        return note.trim() ? { ...rest, note: note.trim() } : rest;
      });
    }),
    renameDeck: vi.fn(async () => undefined),
    setRevisionRemoved: vi.fn(async () => undefined),
    importBackup: vi.fn(async (text: string) =>
      text.includes('"app":"taplens"')
        ? ({ ok: true, matches: 3, decks: 1, guides: 2, skipped: 1 } as const)
        : ({ ok: false, reason: 'not-a-backup' } as const),
    ),
    ...(custom
      ? {
          // Like the background (ADR-0055): rename in place, delete moves the matches to "Other".
          customArchetypes: {
            list: vi.fn(async () => names),
            renameCustomArchetype: vi.fn(async ({ id: target, name }: { id: string; name: string }) => {
              if (names.some((a) => a.id !== target && a.name.toLowerCase() === name.trim().toLowerCase()))
                return { ok: false, reason: 'taken' };
              names = names.map((a) => (a.id === target ? { ...a, name: name.trim() } : a));
              return { ok: true };
            }),
            deleteCustomArchetype: vi.fn(async (target: string) => {
              names = names.filter((a) => a.id !== target);
              stored = stored.map((m) =>
                m.opponentArchetypeId === target ? { ...m, opponentArchetypeId: 'other' } : m,
              );
            }),
          },
        }
      : {}),
  };
  render(
    <Dashboard
      api={api}
      language={lang}
      languages={['en-US']}
      about={about}
      theme={theme}
      {...(update ? { update } : {})}
      {...(bugReport ? { bugReport: () => bugReport } : {})}
      archetypes={[
        { id: 'pauper-affinity', name: 'Affinity', format: 'pauper', signature: [] },
        { id: 'pauper-dimir-terror', name: 'Dimir Terror', format: 'pauper', signature: [] },
        ...(custom ?? []).map((a) => ({ ...a, format: a.format as 'pauper', signature: [] })),
      ]}
    />,
  );
  return { api, theme };
};

const nav = () => screen.getByRole('navigation', { name: 'Dashboard sections' });
const filters = () => screen.getByRole('group', { name: 'Filters' });
const pill = (name: string) => within(filters()).getByRole('combobox', { name });

beforeEach(() => history.replaceState(null, '', '#'));
afterEach(() => {
  vi.restoreAllMocks();
  delete document.documentElement.dataset.theme;
});

describe('<Dashboard /> app shell', () => {
  it('shows the empty state with an import call to action; backup tools live in Settings', async () => {
    setup([]);
    expect(await screen.findByText(/No matches yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import from text' })).toBeInTheDocument();
    await userEvent.setup().click(within(nav()).getByRole('link', { name: 'Settings' }));
    expect(screen.getByRole('button', { name: 'Export backup (JSON)' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Export history (CSV)' })).toBeDisabled();
  });

  it('the TapLens logo links to the public site in a new tab, with a tooltip', async () => {
    setup([]);
    await screen.findByText(/No matches yet/);
    const [logo] = screen
      .getAllByRole('link', { name: 'TapLens website (opens in a new tab)' })
      .filter((link) => link.textContent === 'TapLens');
    expect(logo).toHaveAttribute('href', about.siteUrl);
    expect(logo).toHaveAttribute('target', '_blank');
    expect(logo).toHaveAttribute('rel', 'noopener noreferrer');
    expect(logo).toHaveAttribute('title', 'TapLens website');
  });

  it('explains a load failure and recovers on retry (no endless spinner)', async () => {
    const user = userEvent.setup();
    setup(undefined, { failFirstLoad: true });
    expect(await screen.findByRole('alert')).toHaveTextContent('Your history could not be loaded.');
    expect(screen.getByText('Storage unavailable')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findAllByRole('definition')).toHaveLength(4);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('2 matches on this device')).toBeInTheDocument();
  });

  it('counts one match in the singular, in each language’s own rule', async () => {
    setup([match(1)]);
    expect(await screen.findByText('1 match on this device')).toBeInTheDocument();
    cleanup();
    setup([], { lang: { ...language, getValue: async () => 'fr' } });
    // French counts zero in the singular too.
    expect(await screen.findByText('0 match sur cet appareil')).toBeInTheDocument();
  });

  it('navigates between sections by URL fragment, marks the current one and focuses its title', async () => {
    const user = userEvent.setup();
    setup();
    const heading = await screen.findByRole('heading', { level: 1, name: 'Overview' });
    expect(within(nav()).getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
    await user.click(within(nav()).getByRole('link', { name: 'Matches' }));
    expect(location.hash).toBe('#matches');
    const matches = screen.getByRole('heading', { level: 1, name: 'Matches' });
    expect(matches).toHaveFocus();
    expect(heading).toBe(matches); // one title element, its text follows the section
    expect(within(nav()).getByRole('link', { name: 'Matches' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { name: 'History' })).toBeInTheDocument();

    history.replaceState(null, '', '#sideboard');
    act(() => {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Sideboard' })).toBeInTheDocument();
  });

  it('has exactly five sections, and the 0.3.0 links #guides and #data still land on them', async () => {
    setup(undefined, { view: 'guides' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Sideboard' })).toBeInTheDocument();
    expect(
      within(nav())
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['Overview', 'Matches', 'Decks', 'Sideboard', 'Settings']);
    history.replaceState(null, '', '#data');
    act(() => {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
  });

  it('opens on the section in the URL', async () => {
    setup(undefined, { view: 'decks' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Decks' })).toBeInTheDocument();
  });

  it('credits the publisher and links out safely; shows the version', async () => {
    setup(undefined, { lang: { ...language, getValue: async () => 'it' } });
    await screen.findByRole('heading', { level: 1, name: 'Panoramica' });
    expect(screen.getAllByText('v0.3.0').length).toBeGreaterThan(0);
    const company = screen.getAllByRole('link', { name: /Example Company S\.r\.l\./ })[0] as HTMLElement;
    expect(company).toHaveAttribute('href', 'https://company.example.test');
    expect(screen.getAllByText(/Realizzato da/).length).toBeGreaterThan(0);
    const privacy = screen.getAllByRole('link', { name: /Informativa privacy/ })[0] as HTMLElement;
    expect(privacy).toHaveAttribute('href', 'https://site.example.test/it/privacy');
    const site = screen.getAllByRole('link', { name: /Sito di TapLens/ })[0] as HTMLElement;
    expect(site).toHaveAttribute('href', 'https://site.example.test');
    for (const link of [company, privacy, site]) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });

  it('links a held-back newer version to the store listing, quietly, in a new tab', async () => {
    setup(undefined, { update: { version: '0.4.0', url: LISTING } });
    const link = (
      await screen.findAllByRole('link', { name: /Update available: v0\.4\.0/ })
    )[0] as HTMLElement;
    expect(link).toHaveAttribute('href', LISTING);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveAccessibleName('Update available: v0.4.0 (opens in a new tab)');
  });

  it('shows no update indicator while up to date', async () => {
    setup();
    await screen.findByRole('heading', { level: 1, name: 'Overview' });
    expect(screen.queryByRole('link', { name: /Update available/ })).toBeNull();
  });

  it('offers Dark / Light / Endstep / System in Settings, persists the choice and restores it', async () => {
    const user = userEvent.setup();
    const theme = themePort('light');
    setup(undefined, { theme, view: 'settings' });
    const group = await screen.findByRole('group', { name: 'Theme' });
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('light'));
    expect(within(group).getAllByRole('radio')).toHaveLength(4);
    expect(within(group).getByRole('radio', { name: /^Light/ })).toBeChecked();
    await user.click(within(group).getByRole('radio', { name: /^Tabletop/ }));
    expect(document.documentElement.dataset.theme).toBe('endstep');
    expect(theme.setValue).toHaveBeenCalledWith('endstep');
    await user.click(within(group).getByRole('radio', { name: /^System/ }));
    expect(document.documentElement.dataset.theme).toBe('system');
    await user.click(within(group).getByRole('radio', { name: /^Dark/ }));
    expect(theme.setValue).toHaveBeenLastCalledWith('dark');
  });

  it('follows a theme change made in another view (popup, another tab) without a reload', async () => {
    const theme = themePort('dark');
    setup(undefined, { theme, view: 'settings' });
    const group = await screen.findByRole('group', { name: 'Theme' });
    await waitFor(() => expect(theme.watch).toHaveBeenCalled());
    act(() => theme.emit('endstep'));
    expect(document.documentElement.dataset.theme).toBe('endstep');
    expect(within(group).getByRole('radio', { name: /^Tabletop/ })).toBeChecked();
  });

  it('uses the dark default for an unknown stored value or without storage', async () => {
    const theme = themePort('neon');
    setup(undefined, { theme });
    await screen.findByRole('heading', { level: 1, name: 'Overview' });
    await waitFor(() => expect(theme.getValue).toHaveBeenCalled());
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('keeps Settings usable when the history cannot be loaded', async () => {
    setup(undefined, { failFirstLoad: true, view: 'settings' });
    expect(await screen.findByRole('group', { name: 'Theme' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Language' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export backup (JSON)' })).toBeInTheDocument();
    expect(screen.queryByText('Your history could not be loaded.')).not.toBeInTheDocument();
  });

  it('shows the telemetry opt-in in Settings, off until the player turns it on', async () => {
    setup(undefined, { view: 'settings' });
    const toggle = await screen.findByRole('switch', { name: 'Share anonymous sideboard stats' });
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).toHaveAttribute('aria-checked', 'false');
  });

  it('switches the language in Settings', async () => {
    const user = userEvent.setup();
    const setValue = vi.fn(async () => undefined);
    setup(undefined, { lang: { ...language, getValue: async () => 'auto', setValue }, view: 'settings' });
    await screen.findByRole('heading', { level: 1, name: 'Settings' });
    await pickOption(user, screen.getByRole('combobox', { name: 'Language' }), 'Deutsch');
    expect(setValue).toHaveBeenCalledWith('de');
    expect(screen.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeInTheDocument();
  });

  it('opens the narrow-screen drawer and closes it after navigating', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole('button', { name: 'Open menu' }));
    const drawer = await screen.findByRole('dialog', { name: 'Dashboard sections' });
    await user.click(within(drawer).getByRole('link', { name: 'Sideboard' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { level: 1, name: 'Sideboard' })).toBeInTheDocument();
  });

  it('imports a decklist from the dashboard and shows it under Decks', async () => {
    const user = userEvent.setup();
    const { api } = setup();
    await screen.findByRole('heading', { level: 1, name: 'Overview' });
    await user.click(within(nav()).getByRole('link', { name: 'Decks' }));
    await user.click(screen.getByRole('button', { name: 'Import from text' }));
    const dialog = await screen.findByRole('dialog', { name: 'Import from text' });
    await user.type(within(dialog).getByLabelText('Name'), 'Kuldotha');
    await pickOption(user, within(dialog).getByRole('combobox', { name: 'Format' }), 'Pauper');
    await user.type(within(dialog).getByLabelText('Decklist'), '4 Galvanic Blast');
    await user.click(within(dialog).getByRole('button', { name: 'Save deck' }));
    expect(api.importDeck).toHaveBeenCalledWith({
      name: 'Kuldotha',
      format: 'pauper',
      text: '4 Galvanic Blast',
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Deck “Kuldotha” imported.');
    expect(await screen.findByText('Kuldotha')).toBeInTheDocument();
  });
});

describe('<Dashboard /> overview and history', () => {
  it('summarises the history and draws accessible bars per deck, format and archetype', async () => {
    setup();
    const tiles = await screen.findAllByRole('definition');
    expect(tiles.map((t) => t.textContent)).toEqual(['2', '50%', '100%', '100%']); // games: on the play 2–0, on the draw 2–0
    expect(screen.getByLabelText('Mono Red: 100% win rate over 1 match, record 1–0–0')).toBeInTheDocument();
    expect(screen.getByLabelText('No deck: 0% win rate over 1 match, record 0–1–0')).toBeInTheDocument();
    expect(screen.getByLabelText('Pauper: 100% win rate over 1 match, record 1–0–0')).toBeInTheDocument();
    expect(screen.getAllByText('Show as table')).toHaveLength(3);
  });

  it('shows the record against the opponent in a match’s details, over the whole history (ADR-0063)', async () => {
    const user = userEvent.setup();
    const key = 'AAAAAAAAAAAAAAAAAAAAAA';
    setup(
      [
        match(1, { opponentKey: key }),
        match(2, { opponentKey: key, result: 'loss', format: 'modern' }),
        match(3),
      ],
      {
        view: 'matches',
      },
    );
    await screen.findByRole('heading', { name: 'History' });
    await pickOption(user, pill('Format'), 'Pauper'); // filtered: the record still counts every match
    const [details] = screen.getAllByRole('button', { name: 'Details' });
    await user.click(details as HTMLElement);
    expect(screen.getByText('Against this opponent: 0–1')).toBeVisible();
  });

  it('files every match without a deck under one, from the "No deck" filter (ADR-0062)', async () => {
    const user = userEvent.setup();
    const { api } = setup(
      [match(1), match(2, { deckId: undefined as never }), match(3, { deckId: undefined as never })],
      {
        view: 'matches',
      },
    );
    await screen.findByRole('heading', { name: 'History' });
    expect(screen.queryByText(/matches without a deck/)).not.toBeInTheDocument(); // a mixed list
    await pickOption(user, pill('Deck'), 'No deck');
    expect(screen.getByText('2 matches without a deck')).toBeVisible();
    const assign = screen.getByRole('button', { name: 'Assign' });
    expect(assign).toBeDisabled();
    await pickOption(user, screen.getByRole('combobox', { name: 'Assign to deck' }), 'Mono Red');
    await user.click(assign);
    await waitFor(() =>
      expect(api.assignDeck).toHaveBeenCalledWith({ ids: [id(2), id(3)], deckId: deck.id }),
    );
  });

  it('filters ranked or casual matches, offered once a match says which (ADR-0062)', async () => {
    const user = userEvent.setup();
    setup([match(1, { ranked: true }), match(2, { ranked: false, result: 'loss' }), match(3)], {
      view: 'matches',
    });
    await screen.findByRole('heading', { name: 'History' });
    expect(screen.getAllByRole('row')).toHaveLength(4);
    await pickOption(user, pill('Stakes'), 'Ranked');
    expect(screen.getAllByRole('row')).toHaveLength(2); // header + the ranked match
    await pickOption(user, pill('Stakes'), 'Casual');
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.getByRole('button', { name: /Reset filters/ })).toBeInTheDocument();
  });

  it('keeps the ranked filter off until a match says whether it was ranked', async () => {
    setup(undefined, { view: 'matches' });
    await screen.findByRole('heading', { name: 'History' });
    expect(pill('Stakes')).toHaveAttribute('aria-disabled', 'true');
  });

  it('lists a practice match against a bot in the history but never counts it (ADR-0060)', async () => {
    const user = userEvent.setup();
    const bot = match(3, {
      result: 'loss',
      vsBot: true,
      games: [{ number: 1, onThePlay: false, result: 'loss', opponentCardsSeen: [] }],
    });
    setup([match(1), match(2, { result: 'loss', format: 'modern', deckId: undefined as never }), bot]);
    const tiles = await screen.findAllByRole('definition');
    // Exactly the numbers of the two real matches (see the test above): the bot loss changes nothing.
    expect(tiles.map((t) => t.textContent)).toEqual(['2', '50%', '100%', '100%']);
    expect(screen.getByLabelText('Mono Red: 100% win rate over 1 match, record 1–0–0')).toBeInTheDocument();
    await user.click(within(nav()).getByRole('link', { name: 'Matches' }));
    await screen.findByRole('heading', { name: 'History' });
    expect(screen.getAllByRole('row')).toHaveLength(4); // header + all three matches
    expect(screen.getAllByText('Vs a bot · not in stats')).toHaveLength(1);
  });

  it('filters with pills (deck, revision, format, archetype, result), shows chips and resets', async () => {
    const user = userEvent.setup();
    setup([
      match(1, { deckRevisionId: revision, opponentArchetypeId: 'pauper-affinity' }),
      match(2, { result: 'loss', format: 'modern', deckId: undefined as never }),
      match(3, { result: 'loss' }),
    ]);
    await screen.findAllByRole('definition');
    expect(pill('Revision')).toHaveAttribute('aria-disabled', 'true'); // no deck picked yet
    await pickOption(user, pill('Deck'), 'Mono Red');
    expect(screen.getAllByRole('definition')[0]).toHaveTextContent('2');
    expect(pill('Deck')).toHaveTextContent('Deck: Mono Red');
    await pickOption(user, pill('Revision'), '+2 Fireblast');
    expect(screen.getAllByRole('definition')[0]).toHaveTextContent('1');
    await pickOption(user, pill('Revision'), 'Saved list');
    expect(screen.getAllByRole('definition')[0]).toHaveTextContent('1');

    const chips = screen.getByRole('list', { name: 'Active filters' });
    expect(within(chips).getAllByRole('button')).toHaveLength(2);
    await user.click(within(chips).getByRole('button', { name: 'Remove filter Revision: Saved list' }));
    expect(screen.getAllByRole('definition')[0]).toHaveTextContent('2');

    await pickOption(user, pill('Opponent archetype'), 'Affinity');
    expect(screen.getAllByRole('definition')[0]).toHaveTextContent('1');
    await pickOption(user, pill('Result'), 'Loss');
    expect(screen.getAllByRole('definition')[0]).toHaveTextContent('0');
    await user.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(screen.getAllByRole('definition')[0]).toHaveTextContent('3');
    expect(screen.queryByRole('list', { name: 'Active filters' })).not.toBeInTheDocument();

    await pickOption(user, pill('Format'), 'Modern');
    expect(screen.getAllByRole('definition')[0]).toHaveTextContent('1');
    // Picking another deck drops the revision filter (a revision belongs to one deck).
    await pickOption(user, pill('Deck'), 'Mono Red');
    await pickOption(user, pill('Revision'), '+2 Fireblast');
    await pickOption(user, pill('Deck'), 'No deck');
    expect(pill('Revision')).toHaveTextContent('Revision: All');
  });

  it('says so when the filters match nothing in the history', async () => {
    const user = userEvent.setup();
    setup(undefined, { view: 'matches' });
    const history = (await screen.findByRole('heading', { name: 'History' })).closest(
      'section',
    ) as HTMLElement;
    expect(within(history).getAllByRole('row')).toHaveLength(3); // header + 2
    await pickOption(user, pill('Deck'), 'Mono Red');
    await pickOption(user, pill('Result'), 'Loss');
    expect(screen.getByText('No matches for these filters.')).toBeInTheDocument();
  });

  it('expands match details and deletes a match only after confirming', async () => {
    const user = userEvent.setup();
    const { api } = setup(undefined, { view: 'matches' });
    await screen.findByRole('heading', { name: 'History' });
    const [details] = screen.getAllByRole('button', { name: 'Details' });
    await user.click(details as HTMLElement);
    expect(details).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/Counterspell/)).toBeInTheDocument();
    const [del] = screen.getAllByRole('button', { name: 'Delete' });
    await user.click(del as HTMLElement);
    const dialog = await screen.findByRole('dialog', { name: 'Delete this match?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(api.deleteMatch).not.toHaveBeenCalled();
    await user.click(screen.getAllByRole('button', { name: 'Delete' })[0] as HTMLElement);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete match' }));
    await waitFor(() => expect(api.deleteMatch).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(2));
  });

  it('lets the player correct the format and deck of a match and shows how it was detected', async () => {
    const user = userEvent.setup();
    const own = [{ name: 'Lightning Bolt', count: 2 }];
    const { api } = setup(
      [
        match(1, {
          format: 'modern',
          formatSource: 'legality',
          games: [{ number: 1, onThePlay: true, result: 'win', opponentCardsSeen: [], ownCardsSeen: own }],
        }),
      ],
      { view: 'matches' },
    );
    await screen.findByRole('heading', { name: 'History' });
    await user.click(screen.getByRole('button', { name: 'Details' }));
    expect(screen.getByText('Detected from card legality')).toBeInTheDocument();
    expect(screen.getByText(/Your cards seen: 2 Lightning Bolt/)).toBeInTheDocument();
    await pickOption(user, screen.getByRole('combobox', { name: 'Format of this match' }), 'Pauper');
    await waitFor(() => expect(api.setMatchFormat).toHaveBeenCalledWith({ id: id(1), format: 'pauper' }));
    await pickOption(user, screen.getByRole('combobox', { name: 'Deck of this match' }), 'No deck');
    await waitFor(() => expect(api.setMatchDeck).toHaveBeenCalledWith({ id: id(1), deckId: '' }));
  });
});

describe('<Dashboard /> match notes', () => {
  it('adds, edits and clears a note inline; Esc cancels and focus returns to the row', async () => {
    const user = userEvent.setup();
    const { api } = setup([match(1)], { view: 'matches' });
    await screen.findByRole('heading', { name: 'History' });
    const add = screen.getByRole('button', { name: 'Note' });
    await user.click(add);
    expect(add).toHaveAttribute('aria-expanded', 'true');
    const input = screen.getByRole('textbox', { name: 'Note on this match' });
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute('maxlength', '280');
    await user.type(input, 'Kept a 1-lander, punished{Enter}');
    await waitFor(() =>
      expect(api.setMatchNote).toHaveBeenCalledWith({ id: id(1), note: 'Kept a 1-lander, punished' }),
    );
    expect(await screen.findByText('“Kept a 1-lander, punished”')).toBeInTheDocument();
    const edit = screen.getByRole('button', { name: 'Note' });
    await waitFor(() => expect(edit).toHaveFocus());

    await user.click(edit);
    await user.type(screen.getByRole('textbox', { name: 'Note on this match' }), ' twice{Escape}');
    expect(screen.queryByRole('textbox', { name: 'Note on this match' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Note' })).toHaveFocus());
    expect(api.setMatchNote).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Note' }));
    await user.clear(screen.getByRole('textbox', { name: 'Note on this match' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.setMatchNote).toHaveBeenLastCalledWith({ id: id(1), note: '' }));
    expect(await screen.findByRole('button', { name: 'Note' })).toBeInTheDocument();
    expect(screen.queryByText(/Kept a 1-lander/)).not.toBeInTheDocument();
  });
});

describe('<Dashboard /> data and settings', () => {
  it('exports the backup and the whole history as downloads', async () => {
    const user = userEvent.setup();
    const created: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      created.push(blob as Blob);
      return 'blob:x';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    setup(undefined, { view: 'settings' });
    await user.click(await screen.findByRole('button', { name: 'Export backup (JSON)' }));
    await user.click(screen.getByRole('button', { name: 'Export history (CSV)' }));
    expect(click).toHaveBeenCalledTimes(2);
    expect(JSON.parse(await (created[0] as Blob).text())).toMatchObject({ app: 'taplens', version: 2 });
    const csv = await (created[1] as Blob).text();
    expect(csv).toMatch(/^started_at,ended_at,format,deck/);
    expect(csv.trim().split(/\r?\n/)).toHaveLength(3); // header + every match
  });

  it('imports a backup and reports counts, or rejects a foreign file', async () => {
    const user = userEvent.setup();
    setup(undefined, { view: 'settings' });
    const input = await screen.findByLabelText('Import a backup');
    await user.upload(
      input,
      new File(['{"app":"taplens","version":1}'], 'backup.json', { type: 'application/json' }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Imported 3 matches, 1 decks and 2 sideboard plans (1 skipped).',
    );
    await user.upload(input, new File(['{"hello":1}'], 'other.json', { type: 'application/json' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This file is not a TapLens backup.');
  });
});

describe('opponent deck names in the Sideboard view (ADR-0055)', () => {
  const RAMP = 'custom:pauper:ramp0001';
  const custom = () => [
    { id: RAMP, name: 'Wildfire Ramp', format: 'pauper' },
    { id: 'custom:pauper:poxx0001', name: 'Pox', format: 'pauper' },
  ];
  const section = () => screen.getByRole('region', { name: 'Opponent deck names' });
  /** The Sideboard view on its "Opponent decks" tab. */
  const openNames = async (user: ReturnType<typeof userEvent.setup>) =>
    user.click(await screen.findByRole('tab', { name: 'Opponent decks' }));

  it('lives in the Sideboard view, a tab next to the guides, no longer in Settings', async () => {
    const user = userEvent.setup();
    setup([match(1, { opponentArchetypeId: RAMP })], { view: 'sideboard', custom: custom() });
    const guidesTab = await screen.findByRole('tab', { name: 'Guides' });
    expect(guidesTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Guides');
    expect(screen.getByRole('heading', { level: 1, name: 'Sideboard' })).toBeInTheDocument();
    expect(
      screen.getByText('Your plans per matchup, and the names you gave unlisted opponent decks.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Opponent deck names' })).not.toBeInTheDocument();
    // Arrow keys move between the tabs (and the focus with them); End goes to the last, Home back to
    // the first.
    guidesTab.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'AI import' })).toHaveFocus();
    await user.keyboard('{End}');
    const namesTab = screen.getByRole('tab', { name: 'Opponent decks' });
    expect(namesTab).toHaveFocus();
    expect(namesTab).toHaveAttribute('aria-selected', 'true');
    expect(await within(section()).findByText('Wildfire Ramp')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Sideboard guides' })).not.toBeInTheDocument();
    await user.keyboard('{Home}');
    expect(guidesTab).toHaveFocus();
    expect(screen.getByRole('region', { name: 'Sideboard guides' })).toBeInTheDocument();

    await user.click(within(nav()).getByRole('link', { name: 'Settings' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Opponent deck names' })).not.toBeInTheDocument();
  });

  it('keeps a guide being written, unsaved, while the player checks the names tab', async () => {
    const user = userEvent.setup();
    const { api } = setup([match(1, { opponentArchetypeId: RAMP })], { view: 'sideboard', custom: custom() });
    await pickOption(
      user,
      await screen.findByRole('combobox', { name: 'Opponent archetype' }),
      'Wildfire Ramp',
    );
    await user.type(screen.getByLabelText('Notes'), 'Side in Pyroblast');
    await openNames(user);
    expect(await within(section()).findByText('Wildfire Ramp')).toBeInTheDocument();
    expect(screen.getByLabelText('Notes')).not.toBeVisible(); // still mounted, only hidden
    await user.click(screen.getByRole('tab', { name: 'Guides' }));
    expect(screen.getByLabelText('Notes')).toHaveValue('Side in Pyroblast');
    expect(screen.getByRole('combobox', { name: 'Opponent archetype' })).toHaveTextContent('Wildfire Ramp');
    expect(api.saveGuide).not.toHaveBeenCalled();
  });

  it('without the names, the Sideboard view has the guides and the AI import only', async () => {
    setup(undefined, { view: 'sideboard' });
    expect(await screen.findByRole('region', { name: 'Sideboard guides' })).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Guides', 'AI import']);
  });

  it('groups the names by format, counts in the singular, and says when a name has no matches', async () => {
    const user = userEvent.setup();
    setup([match(1, { opponentArchetypeId: RAMP })], {
      view: 'sideboard',
      custom: [...custom(), { id: 'custom:modern:jund0001', name: 'Jund Sac', format: 'modern' }],
    });
    await openNames(user);
    const pauper = await within(section()).findByRole('list', { name: 'Pauper' });
    expect(
      within(pauper)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      expect.stringMatching(/^Pox\s*No matches yet/),
      expect.stringMatching(/^Wildfire Ramp\s*1 match/),
    ]);
    expect(within(section()).getByRole('list', { name: 'Modern' })).toHaveTextContent('Jund Sac');
    // A name no match uses: deleting it moves nothing, and the question says so.
    await user.click(within(section()).getByRole('button', { name: 'Delete: Pox' }));
    expect(within(section()).getByRole('group', { name: 'Delete: Pox' })).toHaveTextContent(
      'Delete “Pox”? It has no matches; its guides are deleted.',
    );
  });

  it('renames a name everywhere; a name another deck of the format has is refused', async () => {
    const user = userEvent.setup();
    const { api } = setup([match(1, { opponentArchetypeId: RAMP })], { view: 'sideboard', custom: custom() });
    await openNames(user);
    await within(section()).findByText('Wildfire Ramp');
    await user.click(within(section()).getByRole('button', { name: 'Rename: Wildfire Ramp' }));
    const field = within(section()).getByRole('textbox', { name: 'Deck name' });
    expect(field).toHaveFocus();
    await user.clear(field);
    await user.type(field, 'pox{Enter}');
    expect(await within(section()).findByRole('alert')).toHaveTextContent(
      'Another deck of this format already has this name.',
    );
    await user.clear(field);
    await user.type(field, 'Ugin Ramp{Enter}');
    expect(await within(section()).findByText('Ugin Ramp')).toBeInTheDocument();
    expect(api.customArchetypes?.renameCustomArchetype).toHaveBeenLastCalledWith({
      id: RAMP,
      name: 'Ugin Ramp',
    });
    await waitFor(() =>
      expect(within(section()).getByRole('button', { name: 'Rename: Ugin Ramp' })).toHaveFocus(),
    );
    // The new name is the one the guides tab offers too.
    await user.click(screen.getByRole('tab', { name: 'Guides' }));
    await pickOption(user, await screen.findByRole('combobox', { name: 'Opponent archetype' }), 'Ugin Ramp');
  });

  it('deletes a name only after confirming; Cancel keeps it', async () => {
    const user = userEvent.setup();
    const { api } = setup([match(1, { opponentArchetypeId: RAMP })], { view: 'sideboard', custom: custom() });
    await openNames(user);
    await within(section()).findByText('Wildfire Ramp');
    await user.click(within(section()).getByRole('button', { name: 'Delete: Wildfire Ramp' }));
    const ask = within(section()).getByRole('group', { name: 'Delete: Wildfire Ramp' });
    expect(ask).toHaveTextContent('Its match moves to Other');
    await user.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(api.customArchetypes?.deleteCustomArchetype).not.toHaveBeenCalled();
    await user.click(within(section()).getByRole('button', { name: 'Delete: Wildfire Ramp' }));
    await user.click(
      within(within(section()).getByRole('group', { name: 'Delete: Wildfire Ramp' })).getByRole('button', {
        name: 'Delete',
      }),
    );
    await waitFor(() => expect(within(section()).queryByText('Wildfire Ramp')).not.toBeInTheDocument());
    expect(api.customArchetypes?.deleteCustomArchetype).toHaveBeenCalledWith(RAMP);
    expect(screen.getByRole('heading', { name: 'Opponent deck names' })).toHaveFocus();
    expect(within(section()).getByText('Pox')).toBeInTheDocument();
  });

  it('says how to add one when there is none', async () => {
    const user = userEvent.setup();
    setup(undefined, { view: 'sideboard', custom: [] });
    await openNames(user);
    expect(await within(section()).findByText(/pick “Other…” as the opponent/)).toBeInTheDocument();
  });

  it('the Decks view’s guide link always opens the guides tab', async () => {
    const user = userEvent.setup();
    setup(undefined, { view: 'sideboard', custom: custom() });
    await openNames(user);
    await user.click(within(nav()).getByRole('link', { name: 'Decks' }));
    await user.click(await screen.findByRole('button', { name: /^Mono Red/ }));
    await user.click(await screen.findByRole('button', { name: /sideboard guide/i }));
    expect(await screen.findByRole('tab', { name: 'Guides' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('<Dashboard /> header actions: share and report a bug', () => {
  const snapshot = {
    extensionVersion: '0.6.0',
    browser: 'Chrome 143',
    locale: 'en',
    detector: 'idle',
  } as unknown as Awaited<ReturnType<BugReportApi['snapshot']>>;
  const reportApi = (overrides: Partial<BugReportApi> = {}): BugReportApi => ({
    snapshot: vi.fn(async () => snapshot),
    send: vi.fn(async () => ({ status: 'sent', reportId: 'r-42' }) as const),
    openSupport: vi.fn(async () => undefined),
    ...overrides,
  });
  const withShare = (share: ((data: ShareData) => Promise<void>) | undefined) =>
    Object.defineProperty(navigator, 'share', { value: share, configurable: true, writable: true });
  afterEach(() => withShare(undefined));

  it('copies the site link when the browser has no share sheet, and confirms it', async () => {
    const user = userEvent.setup();
    withShare(undefined);
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    setup();
    await user.click(await screen.findByRole('button', { name: 'Share TapLens' }));
    expect(writeText).toHaveBeenCalledWith(about.siteUrl);
    expect(await screen.findByRole('status')).toHaveTextContent(/Link copied/);
  });

  it('opens the native share sheet when there is one; a cancelled sheet is not an error', async () => {
    const user = userEvent.setup();
    const share = vi.fn(async () => {
      throw new DOMException('cancelled', 'AbortError');
    });
    withShare(share);
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    setup();
    await user.click(await screen.findByRole('button', { name: 'Share TapLens' }));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: about.siteUrl, title: 'TapLens' }));
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByText(/Link copied/)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the link to copy by hand when the clipboard is denied', async () => {
    const user = userEvent.setup();
    withShare(undefined);
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(
      new DOMException('denied', 'NotAllowedError'),
    );
    setup();
    await user.click(await screen.findByRole('button', { name: 'Share TapLens' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(`Copy failed. The link is ${about.siteUrl}`);
  });

  it('has no "Report a bug" button when the report is not wired', async () => {
    setup();
    await screen.findByRole('button', { name: 'Share TapLens' });
    expect(screen.queryByRole('button', { name: 'Report a bug' })).not.toBeInTheDocument();
  });

  it('opens the popup report from the round bug button, shows the snapshot and sends it', async () => {
    const user = userEvent.setup();
    const bugReport = reportApi();
    setup(undefined, { bugReport });
    const open = await screen.findByRole('button', { name: 'Report a bug' });
    expect(open).toHaveAttribute('aria-haspopup', 'dialog');
    expect(open).toHaveAttribute('title', 'Report a bug');
    await user.click(open);
    const dialog = await screen.findByRole('dialog', { name: 'Report a bug' });
    expect(within(dialog).getByText(/"extensionVersion": "0.6.0"/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('What happened? (optional)'), '  Chart is empty ');
    await user.click(within(dialog).getByRole('button', { name: 'Send report' }));
    expect(bugReport.send).toHaveBeenCalledWith({ snapshot, description: 'Chart is empty' });
    expect(await within(dialog).findByRole('status')).toHaveTextContent(/your report was sent/);
    expect(within(dialog).getByText('r-42')).toBeInTheDocument();
  });

  it('offers the support page as fallback when sending fails', async () => {
    const user = userEvent.setup();
    const bugReport = reportApi({
      send: vi.fn(async () => ({ status: 'failed', reason: 'network' }) as const),
    });
    vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    setup(undefined, { bugReport });
    await user.click(await screen.findByRole('button', { name: 'Report a bug' }));
    const dialog = await screen.findByRole('dialog', { name: 'Report a bug' });
    await user.click(within(dialog).getByRole('button', { name: 'Send report' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/Sending failed/);
    await user.click(within(dialog).getByRole('button', { name: 'Copy & open the support page' }));
    expect(bugReport.openSupport).toHaveBeenCalled();
  });

  it('explains when the snapshot cannot be built, without opening an empty dialog', async () => {
    const user = userEvent.setup();
    const bugReport = reportApi({ snapshot: vi.fn(async () => Promise.reject(new Error('down'))) });
    setup(undefined, { bugReport });
    await user.click(await screen.findByRole('button', { name: 'Report a bug' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not build the diagnostic snapshot/);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
