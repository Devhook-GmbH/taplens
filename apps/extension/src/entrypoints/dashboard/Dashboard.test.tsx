import type { Deck, Match } from '@taplens/shared';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pickOption } from '../../components/test-utils';
import type { LanguagePreference } from '../../lib/i18n';
import { Dashboard, type DashboardApi } from './Dashboard';
import type { ThemePort } from './theme';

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

const themePort = (initial = 'system'): ThemePort & { setValue: ReturnType<typeof vi.fn> } => ({
  getValue: vi.fn(async () => initial),
  setValue: vi.fn(async () => undefined),
  watch: vi.fn(() => () => undefined),
});

const setup = (
  matches: Match[] = [match(1), match(2, { result: 'loss', format: 'modern', deckId: undefined as never })],
  { failFirstLoad = false, view = '', theme = themePort(), lang = language } = {},
) => {
  if (view) history.replaceState(null, '', `#${view}`);
  let failNext = failFirstLoad;
  let stored = [...matches].map((m) => {
    const copy = { ...m };
    if (copy.deckId === undefined) delete copy.deckId;
    return copy;
  });
  let decks = [deck];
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
    exportBackup: vi.fn(
      async () =>
        ({
          app: 'taplens',
          version: 1,
          exportedAt: '2026-12-13T22:00:00.000Z',
          matches: stored,
          decks: [deck],
        }) as const,
    ),
    listGuides: vi.fn(async () => []),
    saveGuide: vi.fn(async () => ({ ok: false, reason: 'no-deck', problems: [] }) as const),
    deleteGuide: vi.fn(async () => undefined),
    setMatchFormat: vi.fn(async () => undefined),
    setMatchDeck: vi.fn(async () => undefined),
    renameDeck: vi.fn(async () => undefined),
    setRevisionRemoved: vi.fn(async () => undefined),
    importBackup: vi.fn(async (text: string) =>
      text.includes('"app":"taplens"')
        ? ({ ok: true, matches: 3, decks: 1, skipped: 1 } as const)
        : ({ ok: false, reason: 'not-a-backup' } as const),
    ),
  };
  render(
    <Dashboard
      api={api}
      language={lang}
      languages={['en-US']}
      about={about}
      theme={theme}
      archetypes={[
        { id: 'pauper-affinity', name: 'Affinity', format: 'pauper', signature: [] },
        { id: 'pauper-dimir-terror', name: 'Dimir Terror', format: 'pauper', signature: [] },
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
  it('shows the empty state with an import call to action; backup tools stay in Data & settings', async () => {
    setup([]);
    expect(await screen.findByText(/No matches yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import from text' })).toBeInTheDocument();
    await userEvent.setup().click(within(nav()).getByRole('link', { name: 'Data & settings' }));
    expect(screen.getByRole('button', { name: 'Export backup (JSON)' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Export history (CSV)' })).toBeDisabled();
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

    history.replaceState(null, '', '#guides');
    act(() => {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Sideboard guides' })).toBeInTheDocument();
  });

  it('opens on the section in the URL', async () => {
    setup(undefined, { view: 'decks' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Decks & revisions' })).toBeInTheDocument();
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

  it('switches Light / Dark / System, persists it and restores a stored choice', async () => {
    const user = userEvent.setup();
    const theme = themePort('dark');
    setup(undefined, { theme });
    const group = await screen.findByRole('group', { name: 'Theme' });
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'));
    expect(within(group).getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(group).getByRole('button', { name: 'Light' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(theme.setValue).toHaveBeenCalledWith('light');
    await user.click(within(group).getByRole('button', { name: 'System' }));
    expect(document.documentElement.dataset.theme).toBe('system');
  });

  it('falls back to the system theme for an unreadable or unknown stored value', async () => {
    const theme = themePort('neon');
    setup(undefined, { theme });
    await screen.findByRole('group', { name: 'Theme' });
    await waitFor(() => expect(theme.getValue).toHaveBeenCalled());
    expect(document.documentElement.dataset.theme).toBe('system');
  });

  it('switches the language from the header', async () => {
    const user = userEvent.setup();
    const setValue = vi.fn(async () => undefined);
    setup(undefined, { lang: { ...language, getValue: async () => 'auto', setValue } });
    await screen.findByRole('heading', { level: 1, name: 'Overview' });
    await pickOption(user, screen.getByRole('combobox', { name: 'Language' }), 'Deutsch');
    expect(setValue).toHaveBeenCalledWith('de');
    expect(screen.getByRole('heading', { level: 1, name: 'Übersicht' })).toBeInTheDocument();
  });

  it('opens the narrow-screen drawer and closes it after navigating', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole('button', { name: 'Open menu' }));
    const drawer = await screen.findByRole('dialog', { name: 'Dashboard sections' });
    await user.click(within(drawer).getByRole('link', { name: 'Sideboard guides' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('heading', { level: 1, name: 'Sideboard guides' })).toBeInTheDocument();
  });

  it('imports a decklist from the dashboard and shows it under Decks & revisions', async () => {
    const user = userEvent.setup();
    const { api } = setup();
    await screen.findByRole('heading', { level: 1, name: 'Overview' });
    await user.click(within(nav()).getByRole('link', { name: 'Decks & revisions' }));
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
    expect(screen.getByLabelText('Mono Red: 100% win rate over 1 matches, record 1–0–0')).toBeInTheDocument();
    expect(screen.getByLabelText('No deck: 0% win rate over 1 matches, record 0–1–0')).toBeInTheDocument();
    expect(screen.getByLabelText('Pauper: 100% win rate over 1 matches, record 1–0–0')).toBeInTheDocument();
    expect(screen.getAllByText('Show as table')).toHaveLength(3);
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
    setup(undefined, { view: 'data' });
    await user.click(await screen.findByRole('button', { name: 'Export backup (JSON)' }));
    await user.click(screen.getByRole('button', { name: 'Export history (CSV)' }));
    expect(click).toHaveBeenCalledTimes(2);
    expect(JSON.parse(await (created[0] as Blob).text())).toMatchObject({ app: 'taplens', version: 1 });
    const csv = await (created[1] as Blob).text();
    expect(csv).toMatch(/^started_at,ended_at,format,deck/);
    expect(csv.trim().split(/\r?\n/)).toHaveLength(3); // header + every match
  });

  it('imports a backup and reports counts, or rejects a foreign file', async () => {
    const user = userEvent.setup();
    setup(undefined, { view: 'data' });
    const input = await screen.findByLabelText('Import a backup');
    await user.upload(
      input,
      new File(['{"app":"taplens","version":1}'], 'backup.json', { type: 'application/json' }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Imported 3 matches and 1 decks (1 skipped).',
    );
    await user.upload(input, new File(['{"hello":1}'], 'other.json', { type: 'application/json' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This file is not a TapLens backup.');
  });
});
