import type { Deck, Match } from '@taplens/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LanguagePreference } from '../../lib/i18n';
import { Dashboard, type DashboardApi } from './Dashboard';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const deck: Deck = {
  id: id(90),
  name: 'Mono Red',
  format: 'pauper',
  mainboard: [{ name: 'Lightning Bolt', count: 4 }],
  sideboard: [],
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

const setup = (
  matches: Match[] = [match(1), match(2, { result: 'loss', format: 'modern', deckId: undefined as never })],
  { failFirstLoad = false } = {},
) => {
  let failNext = failFirstLoad;
  let stored = [...matches].map((m) => {
    const copy = { ...m };
    if (copy.deckId === undefined) delete copy.deckId;
    return copy;
  });
  const api: DashboardApi = {
    listMatches: vi.fn(async () => {
      if (failNext) {
        failNext = false;
        throw new Error('background restarting');
      }
      return stored;
    }),
    listDecks: vi.fn(async () => [deck]),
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
  render(<Dashboard api={api} language={language} languages={['en-US']} />);
  return { api };
};

afterEach(() => vi.restoreAllMocks());

describe('<Dashboard />', () => {
  it('shows the empty state for a fresh install, with the backup tools still available', async () => {
    setup([]);
    expect(await screen.findByText(/No matches yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export backup (JSON)' })).toBeEnabled();
  });

  it('explains a load failure and recovers on retry (no endless spinner)', async () => {
    const user = userEvent.setup();
    setup(undefined, { failFirstLoad: true });
    expect(await screen.findByRole('alert')).toHaveTextContent('Your history could not be loaded.');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('heading', { name: 'History' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('summarises the history and draws accessible bars per deck, format and archetype', async () => {
    setup();
    const tiles = await screen.findAllByRole('definition');
    expect(tiles.map((t) => t.textContent)).toEqual(['2', '50%', '100%', '100%']); // games: on the play 2–0, on the draw 2–0
    expect(screen.getByLabelText('Mono Red: 100% win rate over 1 matches, record 1–0–0')).toBeInTheDocument();
    expect(screen.getByLabelText('No deck: 0% win rate over 1 matches, record 0–1–0')).toBeInTheDocument();
    expect(screen.getByLabelText('Pauper: 100% win rate over 1 matches, record 1–0–0')).toBeInTheDocument();
    expect(screen.getAllByText('Show as table')).toHaveLength(3);
  });

  it('filters by deck, format and result; empty filters say so', async () => {
    const user = userEvent.setup();
    setup();
    const historySection = (await screen.findByRole('heading', { name: 'History' })).closest(
      'section',
    ) as HTMLElement;
    expect(within(historySection).getAllByRole('row')).toHaveLength(3); // header + 2
    await user.selectOptions(
      within(screen.getByRole('group', { name: 'Filters' })).getByLabelText('Deck'),
      'Mono Red',
    );
    expect(screen.getAllByRole('definition')[0]).toHaveTextContent('1');
    await user.selectOptions(
      within(screen.getByRole('group', { name: 'Filters' })).getByLabelText('Result'),
      'loss',
    );
    expect(screen.getByText('No matches for these filters.')).toBeInTheDocument();
    await user.selectOptions(
      within(screen.getByRole('group', { name: 'Filters' })).getByLabelText('Deck'),
      'All',
    );
    await user.selectOptions(
      within(screen.getByRole('group', { name: 'Filters' })).getByLabelText('Format'),
      'modern',
    );
    expect(screen.getAllByRole('definition')[0]).toHaveTextContent('1');
  });

  it('expands match details and deletes a match only after confirming', async () => {
    const user = userEvent.setup();
    const { api } = setup();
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
    await waitFor(() => expect(screen.getAllByRole('definition')[0]).toHaveTextContent('1'));
  });

  it('exports the backup and the filtered history as downloads', async () => {
    const user = userEvent.setup();
    const created: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      created.push(blob as Blob);
      return 'blob:x';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    setup();
    await screen.findByRole('heading', { name: 'History' });
    await user.click(screen.getByRole('button', { name: 'Export backup (JSON)' }));
    await user.click(screen.getByRole('button', { name: 'Export history (CSV)' }));
    expect(click).toHaveBeenCalledTimes(2);
    expect(JSON.parse(await (created[0] as Blob).text())).toMatchObject({ app: 'taplens', version: 1 });
    expect(await (created[1] as Blob).text()).toMatch(/^started_at,ended_at,format,deck/);
  });

  it('imports a backup and reports counts, or rejects a foreign file', async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByRole('heading', { name: 'History' });
    const input = screen.getByLabelText('Import a backup');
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

  it('lets the player correct the format and deck of a match and shows how it was detected', async () => {
    const user = userEvent.setup();
    const own = [{ name: 'Lightning Bolt', count: 2 }];
    const { api } = setup([
      match(1, {
        format: 'modern',
        formatSource: 'legality',
        games: [{ number: 1, onThePlay: true, result: 'win', opponentCardsSeen: [], ownCardsSeen: own }],
      }),
    ]);
    await screen.findByRole('heading', { name: 'History' });
    await user.click(screen.getByRole('button', { name: 'Details' }));
    expect(screen.getByText('Detected from card legality')).toBeInTheDocument();
    expect(screen.getByText(/Your cards seen: 2 Lightning Bolt/)).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Format of this match' }), 'pauper');
    await waitFor(() => expect(api.setMatchFormat).toHaveBeenCalledWith({ id: id(1), format: 'pauper' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Deck of this match' }), '');
    await waitFor(() => expect(api.setMatchDeck).toHaveBeenCalledWith({ id: id(1), deckId: '' }));
  });
});
