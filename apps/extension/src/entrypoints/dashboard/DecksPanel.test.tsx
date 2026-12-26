import type { Deck, DeckMatchups, Match } from '@taplens/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { pickOption } from '../../components/test-utils';
import { seedArchetypes } from '../../lib/metagame/seed';
import { extensionMessages } from '../../locales';
import { DecksPanel, diffLabel } from './DecksPanel';
import type { ShareCardLoader } from './SharePanel';
import type { ShareCardInput } from './share-card';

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

const renderPanel = (
  decks: Deck[] = [deck, faeries],
  {
    matches = [match(1, 'win'), match(2, 'loss'), match(3, 'win', revision.id)],
    ...extra
  }: { onOpenGuide?: (id: string) => void; loadShareCard?: ShareCardLoader; matches?: Match[] } = {},
) => {
  const matchups: DeckMatchups = { faced: [], plans: [] };
  const api = {
    renameDeck: vi.fn(async () => undefined),
    setRevisionRemoved: vi.fn(async () => undefined),
    listMatchups: vi.fn(async () => matchups),
    setDeckFormat: vi.fn(async () => undefined),
    mergeDecks: vi.fn(async () => undefined),
  };
  const buildTextPdf = vi.fn(() => new Uint8Array([37, 80, 68, 70]));
  const loadPdf = vi.fn(async () => ({ buildTextPdf }));
  const onChanged = vi.fn(async () => undefined);
  render(
    <DecksPanel
      strings={s}
      locale="en"
      decks={decks}
      matches={matches}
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
    expect(screen.getByText('1 deck shown')).toBeInTheDocument();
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
    // Matchups live in the deep dive (no duplicate archetype bars, no play/draw tile).
    expect(screen.queryByText('On the play / on the draw', { selector: 'dt' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: s.tabMatchups }));
    const boros = within(screen.getByRole('tabpanel', { name: s.tabMatchups })).getByRole('row', {
      name: /Boros Energy/,
    });
    expect(within(boros).getAllByRole('cell')[1]).toHaveTextContent(/^67%/);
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

  it('splits the win rate on the play and on the draw, game by game, in the deep dive', async () => {
    const user = userEvent.setup();
    const game = (number: number, onThePlay: boolean, result?: 'win' | 'loss') => ({
      number,
      onThePlay,
      opponentCardsSeen: [],
      ...(result ? { result } : {}),
    });
    renderPanel(undefined, {
      matches: [
        { ...match(1, 'win'), games: [game(1, true, 'win'), game(2, false, 'loss'), game(3, false, 'win')] },
        { ...match(2, 'loss'), games: [game(1, true, 'loss'), game(2, false, 'loss')] },
        { ...match(3, 'win'), games: [game(1, true)] },
      ],
    });
    await user.click(deckCard('Burn'));
    const dive = screen.getByRole('region', { name: s.deepDive });
    expect(within(dive).getByText(/^On the play: 50% win rate over 2 games/)).toBeInTheDocument();
    expect(within(dive).getByText(/^On the draw: 33% win rate over 3 games/)).toBeInTheDocument();
  });

  it('shares the deck as an image: preview, download and copy, built from the deck and its record', async () => {
    const user = userEvent.setup();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:card');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const png = new Blob(['png'], { type: 'image/png' });
    const renderShareCard = vi.fn(async (_input: ShareCardInput) => png);
    const copyImage = vi.fn(async () => undefined);
    const loadShareCard = vi.fn(async () => ({ renderShareCard, canCopyImage: () => true, copyImage }));
    renderPanel(undefined, { loadShareCard });
    await user.click(deckCard('Burn'));
    const share = screen.getByRole('button', { name: 'Share image' });
    await user.click(share);
    expect(share).toHaveAttribute('aria-expanded', 'true');
    const preview = await screen.findByRole('img', { name: 'Share card of Burn: 2–1, 67% win rate' });
    expect(preview).toHaveAttribute('src', 'blob:card');
    const input = renderShareCard.mock.calls[0]?.[0] as ShareCardInput;
    expect(input).toMatchObject({
      deckName: 'Burn',
      format: 'Modern',
      mainTitle: 'Main deck (4)',
      sideTitle: 'Sideboard (3)',
      credit: 'Example S.r.l. · company.example.test',
    });
    expect(input.stats.map((stat) => stat.value)).toEqual(['2–1', '67%', '—', '—']);
    expect(input.more(12)).toBe('+12 more');

    await user.click(screen.getByRole('button', { name: 'Download PNG' }));
    expect(click).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Copy image' }));
    expect(copyImage).toHaveBeenCalledWith(png);
    expect(screen.getByRole('status')).toHaveTextContent('Image copied: paste it in Discord or X.');

    await user.click(share);
    expect(screen.queryByRole('img', { name: /Share card/ })).not.toBeInTheDocument();
    expect(revoke).toHaveBeenCalledWith('blob:card');
  });

  it('offers no copy where the clipboard takes no images, and reports a card that could not be drawn', async () => {
    const user = userEvent.setup();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:card');
    const copyImage = vi.fn(async () => Promise.reject(new Error('denied')));
    const renderShareCard = vi
      .fn<(input: ShareCardInput) => Promise<Blob>>()
      .mockResolvedValueOnce(new Blob(['png']))
      .mockRejectedValueOnce(new Error('canvas unavailable'));
    renderPanel(undefined, {
      loadShareCard: async () => ({ renderShareCard, canCopyImage: () => false, copyImage }),
    });
    await user.click(deckCard('Burn'));
    await user.click(screen.getByRole('button', { name: 'Share image' }));
    await screen.findByRole('button', { name: 'Download PNG' });
    expect(screen.queryByRole('button', { name: 'Copy image' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Share image' }));
    await user.click(screen.getByRole('button', { name: 'Share image' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(s.shareError);
  });
});

describe('<DecksPanel /> deck management (ADR-0062)', () => {
  it('files the deck under another format from Manage', async () => {
    const user = userEvent.setup();
    const { api, onChanged } = renderPanel();
    await user.click(deckCard('Burn'));
    const manage = screen.getByRole('button', { name: s.manageDeck });
    await user.click(manage);
    expect(manage).toHaveAttribute('aria-expanded', 'true');
    await pickOption(user, screen.getByRole('combobox', { name: s.filterFormat }), 'Premodern');
    expect(api.setDeckFormat).toHaveBeenCalledWith({ id: deck.id, format: 'premodern' });
    expect(onChanged).toHaveBeenCalled();
  });

  it('merges the deck into another only after confirming, then goes back to the list', async () => {
    const user = userEvent.setup();
    const { api } = renderPanel();
    await user.click(deckCard('Burn'));
    await user.click(screen.getByRole('button', { name: s.manageDeck }));
    const mergeButton = screen.getByRole('button', { name: s.mergeAction });
    expect(mergeButton).toBeDisabled(); // no target picked yet
    await pickOption(user, screen.getByRole('combobox', { name: s.mergeInto }), 'Faeries');
    await user.click(mergeButton);
    const confirm = screen.getByRole('alert');
    expect(confirm).toHaveTextContent('Move 3 matches to “Faeries” and delete “Burn”?');
    await user.click(within(confirm).getByRole('button', { name: s.cancel }));
    expect(api.mergeDecks).not.toHaveBeenCalled();
    await user.click(mergeButton);
    await user.click(screen.getByRole('button', { name: s.mergeConfirmAction }));
    await waitFor(() => expect(api.mergeDecks).toHaveBeenCalledWith({ from: deck.id, into: faeries.id }));
    expect(await screen.findByRole('button', { name: /^Faeries/ })).toBeInTheDocument(); // back to the list
  });
});
