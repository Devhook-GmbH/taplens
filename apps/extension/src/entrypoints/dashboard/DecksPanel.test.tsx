import type { Deck, Match } from '@taplens/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { extensionMessages } from '../../locales';
import { DecksPanel, diffLabel, groupDecks } from './DecksPanel';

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
  sideboard: [],
  createdAt: TS,
  updatedAt: TS,
  revisions: [revision],
};
const match = (n: number, result: 'win' | 'loss', deckRevisionId?: string): Match => ({
  id: id(100 + n),
  startedAt: TS,
  format: 'modern',
  deckId: deck.id,
  games: [],
  result,
  ...(deckRevisionId ? { deckRevisionId } : {}),
});
const percent = (rate: number | null) => (rate === null ? '—' : `${Math.round(rate * 100)}%`);

const renderPanel = (decks: Deck[] = [deck]) => {
  const api = { renameDeck: vi.fn(async () => undefined), setRevisionRemoved: vi.fn(async () => undefined) };
  const onChanged = vi.fn(async () => undefined);
  render(
    <DecksPanel
      strings={s}
      decks={decks}
      matches={[match(1, 'win'), match(2, 'loss'), match(3, 'win', revision.id)]}
      percent={percent}
      api={api}
      onChanged={onChanged}
    />,
  );
  return { api, onChanged };
};

describe('<DecksPanel /> (deck revisions, ADR-0019)', () => {
  it('shows each deck with a detected badge and the win rate per card change', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByText('Burn'));
    expect(screen.getByText('Detected')).toBeInTheDocument();
    expect(screen.getByText('3 matches · 67% win rate')).toBeInTheDocument();
    const rows = screen.getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Saved list250%—');
    expect(rows[2]).toHaveTextContent('+2 Play with Fire');
    expect(rows[2]).toHaveTextContent('100%+50%');
  });

  it('renames a deck and records the cards a revision took out, refusing unreadable lines', async () => {
    const user = userEvent.setup();
    const { api, onChanged } = renderPanel();
    await user.click(screen.getByText('Burn'));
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

  it('says when there are no decks or no changes yet, and cancels a rename', async () => {
    const user = userEvent.setup();
    renderPanel([]);
    expect(screen.getByText(s.noDecks)).toBeInTheDocument();
    renderPanel([{ ...deck, origin: 'imported', revisions: [] }]);
    await user.click(screen.getAllByText('Burn')[0] as HTMLElement);
    expect(screen.getByText(s.noRevisions)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Rename' })).toBeInTheDocument();
  });

  it('formats a card diff', () => {
    expect(diffLabel({ added: [{ name: 'A', count: 2 }], removed: [{ name: 'B', count: 1 }] })).toBe(
      '+2 A · −1 B',
    );
  });

  it('groups decks by format, then by the folders the player uses on the game client', () => {
    const make = (
      n: number,
      format: Deck['format'],
      folder?: string,
      origin: Deck['origin'] = 'imported',
    ) => ({
      ...deck,
      id: id(n),
      name: `Deck ${n}`,
      format,
      origin,
      revisions: [],
      ...(folder ? { folder } : {}),
    });
    const decks = [
      make(1, 'pauper'),
      make(2, 'modern', 'Tournament', 'synced'),
      make(3, 'modern'),
      make(4, 'modern', 'Brews', 'synced'),
    ];
    expect(
      groupDecks(decks).map((g) => [g.format, g.folders.map((f) => [f.folder, f.decks.map((d) => d.name)])]),
    ).toEqual([
      [
        'modern',
        [
          ['Brews', ['Deck 4']],
          ['Tournament', ['Deck 2']],
          [null, ['Deck 3']],
        ],
      ],
      ['pauper', [[null, ['Deck 1']]]],
    ]);
    renderPanel(decks);
    expect(screen.getByRole('heading', { level: 3, name: 'Modern' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Pauper' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent)).toEqual([
      'Brews',
      'Tournament',
      s.noFolder,
    ]);
    expect(screen.getAllByText(s.synced)).toHaveLength(2);
  });
});
