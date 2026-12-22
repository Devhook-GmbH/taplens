import type { Deck } from '@taplens/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { pickOption } from '../../components/test-utils';
import { extensionMessages } from '../../locales';
import { type ActiveDeckPort, type DeckApi, DeckPicker } from './DeckPicker';

const strings = extensionMessages.en.popup;
const deck = (id: string, name: string): Deck => ({
  id,
  name,
  format: 'pauper',
  mainboard: [
    { name: 'Lightning Bolt', count: 4 },
    { name: 'Mountain', count: 16 },
  ],
  sideboard: [],
  createdAt: '2026-12-13T22:00:00.000Z',
  updatedAt: '2026-12-13T22:00:00.000Z',
});

const setup = (initial: Deck[] = [], activeId = '', analyze?: DeckApi['analyze']) => {
  let stored = [...initial];
  let active = activeId;
  const api: DeckApi = {
    list: vi.fn(async () => stored),
    import: vi.fn(async ({ name, text }) => {
      if (text.includes('0 Shock'))
        return {
          ok: false,
          reason: 'invalid',
          problems: [{ line: 1, code: 'count', text: '0 Shock' }],
        } as const;
      if (text.trim() === '') return { ok: false, reason: 'empty', problems: [] } as const;
      const created = deck('00000000-0000-4000-8000-0000000000aa', name);
      stored = [created, ...stored];
      return { ok: true, deck: created } as const;
    }),
    remove: vi.fn(async (id: string) => {
      stored = stored.filter((d) => d.id !== id);
    }),
    ...(analyze ? { analyze } : {}),
  };
  const port: ActiveDeckPort = {
    getValue: vi.fn(async () => active),
    setValue: vi.fn(async (value: string) => {
      active = value;
    }),
  };
  render(<DeckPicker strings={strings} api={api} active={port} />);
  return { api, port, getActive: () => active };
};

describe('<DeckPicker />', () => {
  it('shows the selected deck with format and size, and persists a new choice', async () => {
    const user = userEvent.setup();
    const { port } = setup(
      [
        deck('00000000-0000-4000-8000-000000000001', 'Burn'),
        deck('00000000-0000-4000-8000-000000000002', 'Tron'),
      ],
      '00000000-0000-4000-8000-000000000002',
    );
    const select = await screen.findByRole('combobox', { name: 'Deck' });
    await waitFor(() => expect(select).toHaveValue('00000000-0000-4000-8000-000000000002'));
    expect(screen.getByText('Pauper · 20 cards')).toBeInTheDocument();
    await user.selectOptions(select, 'Burn');
    expect(port.setValue).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000001');
    await user.selectOptions(select, strings.deckNone);
    expect(port.setValue).toHaveBeenLastCalledWith('');
  });

  it('imports a pasted list, selects it and announces it', async () => {
    const user = userEvent.setup();
    const { api, getActive } = setup();
    await user.click(screen.getByRole('button', { name: 'Import from text' }));
    const dialog = await screen.findByRole('dialog', { name: 'Import from text' });
    await user.type(within(dialog).getByLabelText('Name'), 'Mono Red');
    await pickOption(user, within(dialog).getByRole('combobox', { name: 'Format' }), 'Pauper');
    await user.type(within(dialog).getByLabelText('Decklist'), '4 Lightning Bolt');
    await user.click(within(dialog).getByRole('button', { name: 'Save deck' }));
    expect(api.import).toHaveBeenCalledWith({ name: 'Mono Red', format: 'pauper', text: '4 Lightning Bolt' });
    expect(await screen.findByRole('status')).toHaveTextContent('Deck saved and selected.');
    expect(getActive()).toBe('00000000-0000-4000-8000-0000000000aa');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByRole('combobox', { name: 'Deck' })).toHaveValue(
      '00000000-0000-4000-8000-0000000000aa',
    );
  });

  it('lists unreadable lines with their numbers and keeps the dialog open', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole('button', { name: 'Import from text' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Decklist'), '0 Shock');
    await user.click(within(dialog).getByRole('button', { name: 'Save deck' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Some lines could not be read:');
    expect(alert).toHaveTextContent('Line 1: 0 Shock');
  });

  it('explains a failed save instead of failing silently', async () => {
    const user = userEvent.setup();
    const { api } = setup();
    vi.mocked(api.import).mockRejectedValueOnce(new Error('background restarting'));
    await user.click(screen.getByRole('button', { name: 'Import from text' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Decklist'), '4 Opt');
    await user.click(within(dialog).getByRole('button', { name: 'Save deck' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'The deck could not be saved. Try again.',
    );
  });

  it('deletes the selected deck and falls back to "no deck"', async () => {
    const user = userEvent.setup();
    const { api } = setup(
      [deck('00000000-0000-4000-8000-000000000001', 'Burn')],
      '00000000-0000-4000-8000-000000000001',
    );
    await user.click(await screen.findByRole('button', { name: 'Delete deck Burn' }));
    expect(api.remove).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000001');
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Deck' })).toHaveValue(''));
  });

  it('still renders when the background cannot list decks', async () => {
    const { api } = setup();
    vi.mocked(api.list).mockRejectedValue(new Error('unreachable'));
    expect(await screen.findByRole('combobox', { name: 'Deck' })).toHaveValue('');
  });

  it('smart import: a pasted list fills its name and likely format, offers the formats it fits', async () => {
    const user = userEvent.setup();
    const analyze = vi.fn(async (text: string) => ({
      ...(text.includes('Name Burn') ? { name: 'Burn' } : {}),
      mainboard: 60,
      sideboard: 15,
      problems: 0,
      format: 'modern' as const,
      source: 'legality' as const,
      candidates: ['modern', 'legacy', 'other'] as const,
    }));
    const { api } = setup([], '', analyze);
    await user.click(screen.getByRole('button', { name: 'Import from text' }));
    const dialog = await screen.findByRole('dialog', { name: 'Import from text' });
    await user.click(within(dialog).getByLabelText('Decklist'));
    await user.paste('About\nName Burn\n\nDeck\n4 Lightning Bolt');
    await waitFor(() => expect(within(dialog).getByLabelText('Name')).toHaveValue('Burn'));
    expect(within(dialog).getByRole('combobox', { name: 'Format' })).toHaveTextContent('Modern');
    expect(within(dialog).getByText('60 main deck · 15 sideboard')).toBeInTheDocument();
    const pills = within(dialog).getByRole('group', { name: 'Likely format' });
    expect(
      within(pills)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Modern', 'Legacy']);
    expect(within(pills).getByRole('button', { name: 'Modern' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(pills).getByRole('button', { name: 'Legacy' }));
    expect(within(pills).getByRole('button', { name: 'Legacy' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(dialog).getByRole('button', { name: 'Save deck' }));
    expect(api.import).toHaveBeenCalledWith({
      name: 'Burn',
      format: 'legacy',
      text: 'About\nName Burn\n\nDeck\n4 Lightning Bolt',
    });
  });

  it('smart import never replaces a name or format the player chose, and works without analysis', async () => {
    const user = userEvent.setup();
    const analyze = vi.fn(async () => ({
      name: 'Guessed',
      mainboard: 4,
      sideboard: 0,
      problems: 0,
      format: 'modern' as const,
      source: 'legality' as const,
      candidates: ['modern'] as const,
    }));
    const { api } = setup([], '', analyze);
    await user.click(screen.getByRole('button', { name: 'Import from text' }));
    const dialog = await screen.findByRole('dialog', { name: 'Import from text' });
    await user.type(within(dialog).getByLabelText('Name'), 'Mono Red');
    await pickOption(user, within(dialog).getByRole('combobox', { name: 'Format' }), 'Pauper');
    await user.type(within(dialog).getByLabelText('Decklist'), '4 Lightning Bolt');
    await waitFor(() => expect(analyze).toHaveBeenCalled());
    await screen.findByText('4 main deck · 0 sideboard');
    await user.click(within(dialog).getByRole('button', { name: 'Save deck' }));
    expect(api.import).toHaveBeenCalledWith({ name: 'Mono Red', format: 'pauper', text: '4 Lightning Bolt' });
  });

  it('picking the preselected format is a choice too: a later guess never replaces it', async () => {
    const user = userEvent.setup();
    const analyze = vi.fn(async () => ({
      mainboard: 24,
      sideboard: 3,
      problems: 0,
      format: 'limited' as const,
      source: 'deck-size' as const,
      candidates: ['limited'] as const,
    }));
    const { api } = setup([], '', analyze);
    await user.click(screen.getByRole('button', { name: 'Import from text' }));
    const dialog = await screen.findByRole('dialog', { name: 'Import from text' });
    await user.type(within(dialog).getByLabelText('Name'), 'Mono Red');
    await pickOption(user, within(dialog).getByRole('combobox', { name: 'Format' }), 'Modern');
    await user.type(within(dialog).getByLabelText('Decklist'), '20 Mountain');
    await waitFor(() => expect(analyze).toHaveBeenCalled());
    await screen.findByText('24 main deck · 3 sideboard');
    await user.click(within(dialog).getByRole('button', { name: 'Save deck' }));
    expect(api.import).toHaveBeenCalledWith({ name: 'Mono Red', format: 'modern', text: '20 Mountain' });
  });
});
