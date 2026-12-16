import type { Deck, DeckMatchups, Match } from '@taplens/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { seedArchetypes } from '../../lib/metagame/seed';
import { extensionMessages } from '../../locales';
import { DecksPanel, diffLabel } from './DecksPanel';

const s = extensionMessages.en.dashboard;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TS = '2026-12-01T00:00:00.000Z';
const revision = { id: id(50), added: [{ name: 'Play with Fire', count: 2 }], removed: [], createdAt: TS };
const deck: Deck = {
  id: id(1),
  name: 'Burn',
  format: 'modern',
  origin: 'detected',
  mainboard: [{ name: 'Rift Bolt', count: 4 }],
  sideboard: [{ name: 'Kor Firewalker', count: 3 }],
  createdAt: TS,
  updatedAt: TS,
  revisions: [revision],
};
const faeries: Deck = {
  ...deck,
  id: id(2),
  name: 'Faeries',
  format: 'pauper',
  origin: 'synced',
  folder: 'Tournament',
  mainboard: [{ name: 'Spellstutter Sprite', count: 4 }],
  sideboard: [],
  revisions: [],
};
const match = (n: number, result: 'win' | 'loss', deckRevisionId?: string): Match => ({
  id: id(100 + n),
  startedAt: `2026-12-0${n}T10:00:00.000Z`,
  format: 'modern',
  deckId: deck.id,
  opponentArchetypeId: 'modern-boros-energy',
  games: [],
  result,
  ...(deckRevisionId ? { deckRevisionId } : {}),
});
const percent = (rate: number | null) => (rate === null ? '—' : `${Math.round(rate * 100)}%`);

const renderPanel = (decks: Deck[] = [deck, faeries], extra: { onOpenGuide?: (id: string) => void } = {}) => {
  const matchups: DeckMatchups = { faced: [], plans: [] };
  const api = {
    renameDeck: vi.fn(async () => undefined),
    setRevisionRemoved: vi.fn(async () => undefined),
    listMatchups: vi.fn(async () => matchups),
  };
  const buildTextPdf = vi.fn(() => new Uint8Array([37, 80, 68, 70]));
  const loadPdf = vi.fn(async () => ({ buildTextPdf }));
  const onChanged = vi.fn(async () => undefined);
  render(
    <DecksPanel
      strings={s}
      decks={decks}
      matches={[match(1, 'win'), match(2, 'loss'), match(3, 'win', revision.id)]}
      archetypes={seedArchetypes}
      percent={percent}
      api={api}
      onChanged={onChanged}
      formatDate={(d) => d.toISOString().slice(0, 10)}
      pdf={{
        publisher: 'Example S.r.l.',
        publisherUrl: 'https://company.example.test',
        formatDate: () => '',
        loadPdf,
      }}
      {...extra}
    />,
  );
  return { api, onChanged, loadPdf, buildTextPdf };
};

/** A deck's card: the button whose accessible name starts with the deck's name. */
const deckCard = (name: string) => {
  const found = screen.getAllByRole('button').find((b) => b.textContent?.startsWith(name));
  if (!found) throw new Error(`no card for ${name}`);
  return found;
};

describe('<DecksPanel /> list (ADR-0037)', () => {
  it('shows one card per deck with its format, record, win rate and when it was last played', () => {
    renderPanel();
    const burn = deckCard('Burn');
    expect(burn).toHaveTextContent('Detected');
    expect(burn).toHaveTextContent('Modern');
    expect(burn).toHaveTextContent('2–1–0');
    expect(burn).toHaveTextContent('3 matches · 67% win rate');
    expect(burn).toHaveTextContent('Last played 2026-12-03');
    const fae = deckCard('Faeries');
    expect(fae).toHaveTextContent('Synced');
    expect(fae).toHaveTextContent(/Pauper\s*· Tournament/);
    expect(fae).toHaveTextContent('Not played yet');
    // Most recently played first; no format headings at all.
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Burn');
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
  });

  it('filters by format (only formats with decks, once each) and searches names, folders and cards', async () => {
    const user = userEvent.setup();
    renderPanel();
    const pills = within(screen.getByRole('group', { name: 'Format' })).getAllByRole('button');
    expect(pills.map((p) => p.textContent)).toEqual(['All', 'Pauper', 'Modern']);
    expect(screen.getByRole('button', { name: 'All', pressed: true })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Pauper' }));
    expect(screen.getByRole('button', { name: 'Pauper', pressed: true })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Burn/ })).not.toBeInTheDocument();
    expect(deckCard('Faeries')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'All' }));
    const search = screen.getByRole('searchbox', { name: 'Search decks' });
    await user.type(search, 'rift bolt');
    expect(deckCard('Burn')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Faeries/ })).not.toBeInTheDocument();
    expect(screen.getByText('1 decks shown')).toBeInTheDocument();
    await user.clear(search);
    await user.type(search, 'tournament');
    expect(deckCard('Faeries')).toBeInTheDocument();
    await user.type(search, 'zzz');
    expect(screen.getByText(s.decksFiltered)).toBeInTheDocument();
  });

  it('says when there are no decks yet', () => {
    renderPanel([]);
    expect(screen.getByText(s.noDecks)).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('formats a card diff', () => {
    expect(diffLabel({ added: [{ name: 'A', count: 2 }], removed: [{ name: 'B', count: 1 }] })).toBe(
      '+2 A · −1 B',
    );
  });
});

describe('<DecksPanel /> deck detail (ADR-0037)', () => {
  it('opens a deck: focus on its name, stats, trend, matchups, decklist; back returns focus to its card', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(deckCard('Burn'));
    const heading = screen.getByRole('heading', { level: 2, name: 'Burn' });
    expect(heading).toHaveFocus();
    expect(screen.getByText('Win rate', { selector: 'dt' }).nextSibling).toHaveTextContent('67%');
    expect(screen.getByText('From 100% to 67% over 3 matches.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'From 100% to 67% over 3 matches.' })).toBeInTheDocument();
    expect(
      screen.getByRole('listitem', { name: /Boros Energy: 67% win rate over 3 matches/ }),
    ).toBeInTheDocument();
    const decklist = screen.getByRole('region', { name: 'Decklist' });
    expect(within(decklist).getByText('Main deck (4)')).toBeInTheDocument();
    expect(within(decklist).getByText('Sideboard (3)')).toBeInTheDocument();
    expect(within(decklist).getByText('Kor Firewalker')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /All decks/ }));
    expect(deckCard('Burn')).toHaveFocus();
  });

  it('shows the win rate per card change, renames the deck and records the cards a revision took out', async () => {
    const user = userEvent.setup();
    const { api, onChanged } = renderPanel();
    await user.click(deckCard('Burn'));
    await user.click(screen.getByText(s.cardChanges));
    const changes = screen.getByText(s.cardChanges).closest('details') as HTMLElement;
    const rows = within(changes).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Saved list250%—');
    expect(rows[2]).toHaveTextContent('+2 Play with Fire');
    expect(rows[2]).toHaveTextContent('100%+50%');

    await user.click(screen.getByRole('button', { name: 'Rename' }));
    const input = screen.getByRole('textbox', { name: 'Deck name' });
    await user.clear(input);
    await user.type(input, 'Boros Burn{Enter}');
    await waitFor(() => expect(api.renameDeck).toHaveBeenCalledWith({ id: deck.id, name: 'Boros Burn' }));
    expect(onChanged).toHaveBeenCalled();

    await user.click(screen.getByText('Cards taken out'));
    const box = screen.getByRole('textbox', { name: /Play only shows/ });
    await user.type(box, '0 Rift Bolt');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Some lines could not be read');
    await user.clear(box);
    await user.type(box, '2 Rift Bolt');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.setRevisionRemoved).toHaveBeenCalledWith({
        deckId: deck.id,
        revisionId: revision.id,
        removed: [{ name: 'Rift Bolt', count: 2 }],
      }),
    );
  });

  it('says so for a deck without matches, changes or sideboard, and cancels a rename', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(deckCard('Faeries'));
    expect(screen.getByText(s.trendEmpty)).toBeInTheDocument();
    expect(screen.getByText(s.pickNoSideboard)).toBeInTheDocument();
    await user.click(screen.getByText(s.cardChanges));
    expect(screen.getByText(s.noRevisions)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Rename' })).toBeInTheDocument();
  });

  it('opens the deck in the Sideboard view and exports its 2-page PDF', async () => {
    const user = userEvent.setup();
    const onOpenGuide = vi.fn();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:pdf');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const { api, loadPdf, buildTextPdf } = renderPanel(undefined, { onOpenGuide });
    await user.click(deckCard('Burn'));
    await user.click(screen.getByRole('button', { name: 'Edit sideboard guide' }));
    expect(onOpenGuide).toHaveBeenCalledWith(deck.id);

    await user.click(screen.getByRole('button', { name: 'Export PDF (2 pages)' }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(api.listMatchups).toHaveBeenCalledWith(deck.id);
    expect(loadPdf).toHaveBeenCalled();
    const [, options] = buildTextPdf.mock.calls[0] as unknown as [unknown, { footer: { credit: unknown } }];
    expect(options.footer.credit).toMatchObject({
      name: 'Example S.r.l.',
      url: 'https://company.example.test',
    });
  });

  it('reports a PDF that could not be made', async () => {
    const user = userEvent.setup();
    const { api } = renderPanel();
    api.listMatchups.mockRejectedValueOnce(new Error('No response'));
    await user.click(deckCard('Burn'));
    await user.click(screen.getByRole('button', { name: 'Export PDF (2 pages)' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(s.pdfError);
  });
});
