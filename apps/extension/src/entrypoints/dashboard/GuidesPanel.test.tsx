import type { Deck, SideboardGuide } from '@taplens/shared';
import { buildTextPdf } from '@taplens/shared/pdf';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pickOption } from '../../components/test-utils';
import { seedArchetypes } from '../../lib/metagame/seed';
import { extensionMessages } from '../../locales';
import { deckSheet, type GuidesApi, GuidesPanel } from './GuidesPanel';

const s = extensionMessages.en.dashboard;
const deck: Deck = {
  id: '00000000-0000-4000-8000-0000000000d1',
  name: 'Mono Red',
  format: 'modern',
  mainboard: [
    { name: 'Lava Spike', count: 4 },
    { name: 'Mountain', count: 20 },
  ],
  sideboard: [{ name: 'Kor Firewalker', count: 3 }],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const saved: SideboardGuide = {
  id: '00000000-0000-4000-8000-0000000000aa',
  deckId: deck.id,
  opponentArchetypeId: 'modern-burn',
  plan: { in: [{ name: 'Kor Firewalker', count: 2 }], out: [{ name: 'Lava Spike', count: 2 }] },
  notes: 'Watch out for Skullcrack',
  updatedAt: '2026-12-13T22:00:00.000Z',
};

const setup = (guides: SideboardGuide[] = []) => {
  let stored = [...guides];
  const api: GuidesApi = {
    listGuides: vi.fn(async () => stored),
    saveGuide: vi.fn(async (input) => {
      if (input.inText.includes('0 '))
        return {
          ok: false,
          reason: 'invalid',
          side: 'in',
          problems: [{ line: 1, code: 'count', text: '0 Kor Firewalker' }],
        } as const;
      const guide = { ...saved, opponentArchetypeId: input.opponentArchetypeId, notes: input.notes };
      stored = [guide];
      const warnings = input.inText.includes('4')
        ? [{ kind: 'not-in-sideboard', card: 'Kor Firewalker', wanted: 4, available: 3 } as const]
        : [];
      return { ok: true, guide, warnings } as const;
    }),
    deleteGuide: vi.fn(async () => {
      stored = [];
    }),
  };
  const loadPdf = vi.fn(async () => ({ buildTextPdf }));
  render(
    <GuidesPanel
      strings={s}
      decks={[deck]}
      archetypes={seedArchetypes}
      api={api}
      formatDate={() => '13 December 2026'}
      loadPdf={loadPdf}
    />,
  );
  return { api, loadPdf };
};

afterEach(() => vi.restoreAllMocks());

describe('<GuidesPanel /> (Step 4)', () => {
  it('saves a plan for the chosen matchup and lists it', async () => {
    const user = userEvent.setup();
    const { api } = setup();
    expect(await screen.findByText('No guides for this deck yet.')).toBeInTheDocument();
    await pickOption(user, screen.getByRole('combobox', { name: 'Opponent archetype' }), 'Burn · Modern');
    await user.type(screen.getByLabelText('In'), '2 Kor Firewalker');
    await user.type(screen.getByLabelText('Out'), '2 Lava Spike');
    await user.type(screen.getByLabelText('Notes'), 'Watch out');
    await user.click(screen.getByRole('button', { name: 'Save guide' }));
    expect(api.saveGuide).toHaveBeenCalledWith({
      deckId: deck.id,
      opponentArchetypeId: 'modern-burn',
      inText: '2 Kor Firewalker',
      outText: '2 Lava Spike',
      notes: 'Watch out',
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Guide saved.');
    expect(await screen.findByRole('button', { name: 'Edit guide vs Burn' })).toBeInTheDocument();
  });

  it('saves with warnings when the plan does not fit the deck, refuses unreadable lines', async () => {
    const user = userEvent.setup();
    setup();
    await user.type(screen.getByLabelText('In'), '4 Kor Firewalker');
    await user.click(screen.getByRole('button', { name: 'Save guide' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Kor Firewalker: 4 in, but 3 in the sideboard',
    );
    await user.clear(screen.getByLabelText('In'));
    await user.type(screen.getByLabelText('In'), '0 Kor Firewalker');
    await user.click(screen.getByRole('button', { name: 'Save guide' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('In · 1: 0 Kor Firewalker');
  });

  it('edits and deletes an existing guide', async () => {
    const user = userEvent.setup();
    const { api } = setup([saved]);
    await user.click(await screen.findByRole('button', { name: 'Edit guide vs Burn' }));
    expect(screen.getByLabelText('In')).toHaveValue('2 Kor Firewalker');
    expect(screen.getByLabelText('Notes')).toHaveValue('Watch out for Skullcrack');
    await user.click(screen.getByRole('button', { name: 'Delete guide vs Burn' }));
    expect(api.deleteGuide).toHaveBeenCalledWith(saved.id);
    expect(await screen.findByText('No guides for this deck yet.')).toBeInTheDocument();
  });

  it('downloads a PDF with the decklist and the guides, loading the writer on demand', async () => {
    const user = userEvent.setup();
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
      blobs.push(b as Blob);
      return 'blob:pdf';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const { loadPdf } = setup([saved]);
    await screen.findByRole('button', { name: 'Edit guide vs Burn' });
    expect(loadPdf).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Download PDF (decklist and guides)' }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    const pdf = new TextDecoder('latin1').decode(new Uint8Array(await (blobs[0] as Blob).arrayBuffer()));
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf).toContain('(Mono Red) Tj');
    expect(pdf).toContain('(+2 Kor Firewalker) Tj');
    expect(pdf).toContain('(Sideboard plan vs Burn) Tj');
  });

  it('asks for a deck first when there is none', () => {
    render(
      <GuidesPanel
        strings={s}
        decks={[]}
        archetypes={seedArchetypes}
        api={{ listGuides: vi.fn(), saveGuide: vi.fn(), deleteGuide: vi.fn() }}
        formatDate={() => ''}
      />,
    );
    expect(screen.getByText('Import a deck first, in Decks & revisions.')).toBeInTheDocument();
  });
});

describe('deckSheet', () => {
  it('orders main deck, sideboard, plans (ASCII signs for the PDF) and the footer', () => {
    const blocks = deckSheet(
      deck,
      [saved],
      (id) => (id === 'modern-burn' ? 'Burn' : id),
      s,
      '13 December 2026',
    );
    const texts = blocks.flatMap((b) => ('text' in b ? [b.text] : []));
    expect(texts).toEqual([
      'Mono Red',
      'Modern',
      'Main deck (24)',
      '4 Lava Spike',
      '20 Mountain',
      'Sideboard (3)',
      '3 Kor Firewalker',
      'Sideboard plan vs Burn',
      '+2 Kor Firewalker',
      '-2 Lava Spike',
      'Watch out for Skullcrack',
      'Generated by TapLens on 13 December 2026',
    ]);
    expect(within(document.body).queryByText('x')).toBeNull();
  });
});
