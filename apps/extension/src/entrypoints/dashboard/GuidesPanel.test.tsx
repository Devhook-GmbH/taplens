import type { Deck, DeckMatchups, Match, SideboardGuide } from '@taplens/shared';
import { buildTextPdf } from '@taplens/shared/pdf';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pickOption } from '../../components/test-utils';
import type { GuideInput } from '../../lib/decks/guide-service';
import { seedArchetypes } from '../../lib/metagame/seed';
import { extensionMessages } from '../../locales';
import { type GuidesApi, GuidesPanel } from './GuidesPanel';

const s = extensionMessages.en.dashboard;
const TS = '2026-12-01T00:00:00.000Z';
const monoRed: Deck = {
  id: '00000000-0000-4000-8000-0000000000d1',
  name: 'Mono Red',
  format: 'modern',
  mainboard: [
    { name: 'Lava Spike', count: 4 },
    { name: 'Mountain', count: 20 },
  ],
  sideboard: [{ name: 'Kor Firewalker', count: 3 }],
  createdAt: TS,
  updatedAt: TS,
};
const deadpool: Deck = {
  id: '00000000-0000-4000-8000-0000000000d2',
  name: 'Deadpool',
  format: 'commander',
  mainboard: [{ name: 'Sol Ring', count: 1 }],
  sideboard: [],
  createdAt: TS,
  updatedAt: TS,
};
const played = (deck: Deck, day: number): Match => ({
  id: `00000000-0000-4000-8000-0000000001${String(day).padStart(2, '0')}`,
  startedAt: `2026-12-${String(day).padStart(2, '0')}T10:00:00.000Z`,
  format: deck.format,
  deckId: deck.id,
  games: [],
});
const saved: SideboardGuide = {
  id: '00000000-0000-4000-8000-0000000000aa',
  deckId: monoRed.id,
  opponentArchetypeId: 'modern-burn',
  plan: { in: [{ name: 'Kor Firewalker', count: 2 }], out: [{ name: 'Lava Spike', count: 2 }] },
  notes: 'Watch out for Skullcrack',
  updatedAt: '2026-12-13T22:00:00.000Z',
};
const learnedBurn: DeckMatchups = {
  faced: ['modern-burn'],
  plans: [
    {
      archetypeId: 'modern-burn',
      guide: null,
      learned: {
        matches: 2,
        at: '2026-12-12T10:00:00.000Z',
        in: [{ name: 'Kor Firewalker', count: 2, matches: 2 }],
        out: [{ name: 'Lava Spike', count: 2, matches: 2 }],
      },
    },
  ],
};

const setup = ({
  decks = [monoRed],
  matches = [],
  matchups = { faced: [], plans: [] },
}: {
  decks?: Deck[];
  matches?: Match[];
  matchups?: DeckMatchups;
} = {}) => {
  let current: DeckMatchups = matchups;
  const api = {
    listMatchups: vi.fn(async (_deckId: string) => current),
    saveGuide: vi.fn(async (input: GuideInput) => {
      const guide = { ...saved, ...input, notes: input.notes };
      current = {
        ...current,
        plans: [
          ...current.plans.filter((p) => p.archetypeId !== input.opponentArchetypeId),
          { archetypeId: input.opponentArchetypeId, guide, learned: null },
        ],
      };
      const size = (side: 'in' | 'out') => input.plan[side].reduce((n, e) => n + e.count, 0);
      return {
        ok: true,
        guide,
        warnings:
          size('in') === size('out')
            ? []
            : [{ kind: 'unbalanced', incoming: size('in'), outgoing: size('out') } as const],
      } as const;
    }),
    deleteGuide: vi.fn(async (id: string) => {
      current = { ...current, plans: current.plans.filter((p) => p.guide?.id !== id) };
    }),
  } satisfies GuidesApi;
  const loadPdf = vi.fn(async () => ({ buildTextPdf }));
  render(
    <GuidesPanel
      strings={s}
      decks={decks}
      matches={matches}
      archetypes={seedArchetypes}
      api={api}
      formatDate={() => '13 December 2026'}
      publisher="Example S.r.l."
      publisherUrl="https://company.example.test"
      loadPdf={loadPdf}
    />,
  );
  /** Plans as the background answers them from now on (a match sideboarded meanwhile). */
  const answer = (next: DeckMatchups) => {
    current = next;
  };
  return { api, loadPdf, answer };
};
/** The player sideboarded 3/3 against Burn in a match after saving their guide (2026-12-13). */
const sidedAfterGuide = {
  matches: 1,
  at: '2026-12-15T21:00:00.000Z',
  in: [{ name: 'Kor Firewalker', count: 3, matches: 1 }],
  out: [{ name: 'Lava Spike', count: 3, matches: 1 }],
};
const backToTab = () => document.dispatchEvent(new Event('visibilitychange'));

const group = (name: string) => screen.getByRole('group', { name });
const archetypeOptions = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('combobox', { name: 'Opponent archetype' }));
  const names = screen.getAllByRole('option').map((o) => o.textContent ?? '');
  await user.keyboard('{Escape}');
  return names;
};

afterEach(() => vi.restoreAllMocks());

describe('<GuidesPanel /> Format → Deck → opponent archetypes', () => {
  it('opens on the format of the deck played last, and offers only archetypes of that format', async () => {
    const user = userEvent.setup();
    const { api } = setup({ decks: [monoRed, deadpool], matches: [played(monoRed, 3), played(deadpool, 9)] });
    const formats = group('Format');
    expect(within(formats).getByRole('button', { name: 'Commander' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(formats).getByRole('button', { name: 'Modern' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('combobox', { name: 'Deck' })).toHaveTextContent('Deadpool');
    await waitFor(() => expect(api.listMatchups).toHaveBeenCalledWith(deadpool.id));

    const commander = await archetypeOptions(user);
    expect(commander).toHaveLength(seedArchetypes.filter((a) => a.format === 'commander').length);
    expect(commander).toContain('Edgar Markov');
    expect(commander.join('|')).not.toMatch(/Izzet Prowess|Burn|Standard|Modern/);

    await user.click(within(formats).getByRole('button', { name: 'Modern' }));
    expect(screen.getByRole('combobox', { name: 'Deck' })).toHaveTextContent('Mono Red');
    await waitFor(() => expect(api.listMatchups).toHaveBeenLastCalledWith(monoRed.id));
    const modern = await archetypeOptions(user);
    expect(modern).toContain('Burn');
    expect(modern.filter((n) => n === 'Izzet Prowess')).toHaveLength(1); // the Modern one only
    expect(modern).not.toContain('Edgar Markov');
  });

  it('lists in the deck picker only the decks of the chosen format', async () => {
    const user = userEvent.setup();
    setup({ decks: [monoRed, deadpool] });
    await user.click(within(group('Format')).getByRole('button', { name: 'Modern' }));
    await user.click(screen.getByRole('combobox', { name: 'Deck' }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Mono Red']);
  });
});

describe('<GuidesPanel /> matchup table', () => {
  it('surfaces the swaps recorded in the last match, badged, and loads them in the editor', async () => {
    const user = userEvent.setup();
    const { api } = setup({ matchups: learnedBurn });
    const table = await screen.findByRole('table', { name: 'Matchup plans' });
    const row = within(table).getByRole('row', { name: /Burn/ });
    expect(row).toHaveTextContent('+2 Kor Firewalker');
    expect(row).toHaveTextContent('−2 Lava Spike');
    expect(row).toHaveTextContent('From last match');
    expect(screen.queryByText(/No plans for this deck yet/)).toBeNull();

    // The editor opens on it, already filled in from the match: review, then save as a guide.
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Opponent archetype' })).toHaveTextContent('Burn'),
    );
    expect(
      screen.getByText('Filled in from your last match against Burn: adjust it and save.'),
    ).toBeVisible();
    expect(screen.getByText('+2 in / −2 out')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save guide' }));
    expect(api.saveGuide).toHaveBeenCalledWith({
      deckId: monoRed.id,
      opponentArchetypeId: 'modern-burn',
      plan: { in: [{ name: 'Kor Firewalker', count: 2 }], out: [{ name: 'Lava Spike', count: 2 }] },
      notes: '',
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Guide saved.');
    await waitFor(() => expect(within(table).getByRole('row', { name: /Burn/ })).toHaveTextContent('Saved'));
    expect(screen.queryByText(/Filled in from your last match/)).toBeNull();
  });

  it('says so when the deck has no plan yet', async () => {
    setup();
    expect(await screen.findByText(/No plans for this deck yet/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('edits and deletes a saved guide', async () => {
    const user = userEvent.setup();
    const { api } = setup({
      matchups: { faced: [], plans: [{ archetypeId: 'modern-burn', guide: saved, learned: null }] },
    });
    // Short visible labels per row; the full action (with the matchup) is the accessible name.
    const edit = await screen.findByRole('button', { name: 'Edit guide vs Burn' });
    expect(edit).toHaveTextContent(/^Edit$/);
    expect(screen.getByRole('button', { name: 'Delete guide vs Burn' })).toHaveTextContent(/^Delete$/);
    await user.click(edit);
    expect(screen.getByRole('heading', { name: 'Edit a plan' })).toHaveFocus();
    expect(screen.getByLabelText('Notes')).toHaveValue('Watch out for Skullcrack');
    expect(within(group('In — from your sideboard')).getByText('+2')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Delete guide vs Burn' }));
    expect(api.deleteGuide).toHaveBeenCalledWith(saved.id);
    expect(await screen.findByText(/No plans for this deck yet/)).toBeInTheDocument();
  });
});

describe('<GuidesPanel /> latest plan of a matchup (guide or real sideboarding)', () => {
  it('shows a sideboarding newer than the saved guide, with the guide’s notes, ready to edit', async () => {
    const user = userEvent.setup();
    const { api } = setup({
      matchups: {
        faced: ['modern-burn'],
        plans: [{ archetypeId: 'modern-burn', guide: saved, learned: sidedAfterGuide }],
      },
    });
    const table = await screen.findByRole('table', { name: 'Matchup plans' });
    const row = within(table).getByRole('row', { name: /Burn/ });
    expect(row).toHaveTextContent('+3 Kor Firewalker');
    expect(row).toHaveTextContent('−3 Lava Spike');
    expect(row).toHaveTextContent('From last match');
    // Encountering the matchup opens it on that plan, notes kept, editable.
    await waitFor(() => expect(screen.getByText('+3 in / −3 out')).toBeVisible());
    expect(screen.getByLabelText('Notes')).toHaveValue('Watch out for Skullcrack');
    expect(
      screen.getByText('Filled in from your last match against Burn: adjust it and save.'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Delete guide vs Burn' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save guide' }));
    expect(api.saveGuide).toHaveBeenCalledWith({
      deckId: monoRed.id,
      opponentArchetypeId: 'modern-burn',
      plan: { in: [{ name: 'Kor Firewalker', count: 3 }], out: [{ name: 'Lava Spike', count: 3 }] },
      notes: 'Watch out for Skullcrack',
    });
  });

  it('keeps the saved guide when it is newer than the last sideboarding', async () => {
    setup({
      matchups: {
        faced: ['modern-burn'],
        plans: [
          {
            archetypeId: 'modern-burn',
            guide: saved,
            learned: { ...sidedAfterGuide, at: '2026-12-11T21:00:00.000Z' },
          },
        ],
      },
    });
    const table = await screen.findByRole('table', { name: 'Matchup plans' });
    expect(within(table).getByRole('row', { name: /Burn/ })).toHaveTextContent('Saved');
    await waitFor(() => expect(screen.getByText('+2 in / −2 out')).toBeVisible());
    expect(screen.queryByText(/Filled in from your last match/)).toBeNull();
  });

  it('back from the game tab, loads the matchup’s new plan unless the player is editing it', async () => {
    const user = userEvent.setup();
    const guideOnly = { faced: [], plans: [{ archetypeId: 'modern-burn', guide: saved, learned: null }] };
    const sided = {
      faced: ['modern-burn'],
      plans: [{ archetypeId: 'modern-burn', guide: saved, learned: sidedAfterGuide }],
    };
    const { answer } = setup({ matchups: guideOnly });
    await waitFor(() => expect(screen.getByText('+2 in / −2 out')).toBeVisible());

    answer(sided);
    backToTab();
    await waitFor(() => expect(screen.getByText('+3 in / −3 out')).toBeVisible());
    expect(screen.getByLabelText('Notes')).toHaveValue('Watch out for Skullcrack');

    // Unsaved edits are never replaced by a refresh.
    await user.type(screen.getByLabelText('Notes'), '!');
    answer(guideOnly);
    backToTab();
    await waitFor(() =>
      expect(
        within(screen.getByRole('table', { name: 'Matchup plans' })).getByRole('row', { name: /Burn/ }),
      ).toHaveTextContent('Saved'),
    );
    expect(screen.getByText('+3 in / −3 out')).toBeVisible();
    expect(screen.getByLabelText('Notes')).toHaveValue('Watch out for Skullcrack!');
  });
});

describe('<GuidesPanel /> card picker', () => {
  it('builds the plan with + and − on the deck’s own cards, within the copies it has, and shows the balance', async () => {
    const user = userEvent.setup();
    const { api } = setup();
    await screen.findByText(/No plans for this deck yet/);
    await pickOption(user, screen.getByRole('combobox', { name: 'Opponent archetype' }), 'Burn');
    const incoming = group('In — from your sideboard');
    const outgoing = group('Out — from your main deck');
    const addKor = within(incoming).getByRole('button', { name: 'Add one Kor Firewalker' });
    expect(within(incoming).getByRole('button', { name: 'Remove one Kor Firewalker' })).toBeDisabled();
    for (let i = 0; i < 3; i++) await user.click(addKor);
    expect(addKor).toBeDisabled(); // 3 in the sideboard
    expect(screen.getByText('+3 in / −0 out')).toBeVisible();
    expect(screen.getByText('3 in, 0 out: the deck size changes')).toBeVisible();

    const addSpike = within(outgoing).getByRole('button', { name: 'Add one Lava Spike' });
    for (let i = 0; i < 5; i++) await user.click(addSpike);
    expect(addSpike).toBeDisabled(); // 4 in the main deck
    await user.click(within(outgoing).getByRole('button', { name: 'Remove one Lava Spike' }));
    expect(screen.getByText('+3 in / −3 out')).toBeVisible();
    expect(screen.getByText('Balanced')).toBeVisible();
    // Only the deck's cards: no free-text lists to type.
    expect(screen.queryByRole('textbox', { name: 'In' })).toBeNull();

    await user.type(screen.getByLabelText('Notes'), 'Keep Spikes on the play');
    await user.click(screen.getByRole('button', { name: 'Save guide' }));
    expect(api.saveGuide).toHaveBeenCalledWith({
      deckId: monoRed.id,
      opponentArchetypeId: 'modern-burn',
      plan: { in: [{ name: 'Kor Firewalker', count: 3 }], out: [{ name: 'Lava Spike', count: 3 }] },
      notes: 'Keep Spikes on the play',
    });
  });

  it('keeps a saved card the deck no longer has, which can only be taken off', async () => {
    const user = userEvent.setup();
    setup({
      matchups: {
        faced: [],
        plans: [
          {
            archetypeId: 'modern-burn',
            guide: { ...saved, plan: { in: [{ name: 'Leyline of Sanctity', count: 2 }], out: [] } },
            learned: null,
          },
        ],
      },
    });
    const incoming = await waitFor(() => group('In — from your sideboard'));
    await waitFor(() => expect(within(incoming).getByText(/no longer in the deck/)).toBeVisible());
    expect(within(incoming).getByRole('button', { name: 'Add one Leyline of Sanctity' })).toBeDisabled();
    await user.click(within(incoming).getByRole('button', { name: 'Remove one Leyline of Sanctity' }));
    expect(screen.getByText('+1 in / −0 out')).toBeVisible();
  });

  it('says when the deck has no sideboard to bring in from', async () => {
    setup({ decks: [deadpool] });
    expect(await screen.findByText('This deck has no sideboard.')).toBeVisible();
  });
});

describe('<GuidesPanel /> plans unreadable', () => {
  it('shows an error with a retry', async () => {
    const user = userEvent.setup();
    const api: GuidesApi = {
      listMatchups: vi
        .fn<GuidesApi['listMatchups']>()
        .mockRejectedValueOnce(new Error('storage'))
        .mockResolvedValue(learnedBurn),
      saveGuide: vi.fn(),
      deleteGuide: vi.fn(),
    };
    render(
      <GuidesPanel
        strings={s}
        decks={[monoRed]}
        archetypes={seedArchetypes}
        api={api}
        formatDate={() => ''}
        publisher="Example"
        publisherUrl="https://company.example.test"
      />,
    );
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Your plans could not be loaded.');
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('table', { name: 'Matchup plans' })).toBeInTheDocument();
  });

  it('keeps the editor usable when the plans cannot be loaded (regression)', async () => {
    // A background of another build answered nothing: the editor used to show "This deck has no
    // sideboard" / "No main deck cards saved" and an empty archetype for a deck that has both.
    const api: GuidesApi = {
      listMatchups: vi.fn<GuidesApi['listMatchups']>().mockRejectedValue(new Error('No response')),
      saveGuide: vi.fn(),
      deleteGuide: vi.fn(),
    };
    render(
      <GuidesPanel
        strings={s}
        decks={[monoRed]}
        archetypes={seedArchetypes}
        api={api}
        formatDate={() => ''}
        publisher="Example"
        publisherUrl="https://company.example.test"
      />,
    );
    await screen.findByRole('alert');
    expect(within(group('In — from your sideboard')).getByText('Kor Firewalker')).toBeInTheDocument();
    expect(within(group('Out — from your main deck')).getByText('Lava Spike')).toBeInTheDocument();
    expect(screen.queryByText('This deck has no sideboard.')).not.toBeInTheDocument();
    // The catalogue's archetypes still fill the editor (one is chosen once the failure is known).
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Opponent archetype' })).not.toHaveTextContent(/^$/),
    );
  });

  it('opens on the deck chosen in Decks, in its format', async () => {
    const api: GuidesApi = {
      listMatchups: vi.fn(async () => ({ faced: [], plans: [] })),
      saveGuide: vi.fn(),
      deleteGuide: vi.fn(),
    };
    render(
      <GuidesPanel
        strings={s}
        decks={[monoRed, deadpool]}
        archetypes={seedArchetypes}
        api={api}
        formatDate={() => ''}
        publisher="Example"
        publisherUrl="https://company.example.test"
        initialDeckId={deadpool.id}
      />,
    );
    expect(screen.getByRole('button', { name: 'Commander', pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Deck' })).toHaveTextContent('Deadpool');
    await waitFor(() => expect(api.listMatchups).toHaveBeenCalledWith(deadpool.id));
  });

  it('reports a plan that could not be saved', async () => {
    const user = userEvent.setup();
    const { api } = setup({ matchups: learnedBurn });
    api.saveGuide.mockRejectedValueOnce(new Error('quota'));
    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Save guide' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The plan could not be saved. Try again.');
  });
});

describe('<GuidesPanel /> PDF', () => {
  it('downloads a two-page sheet: decklist, then the guide table, branded, loading the writer on demand', async () => {
    const user = userEvent.setup();
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
      blobs.push(b as Blob);
      return 'blob:pdf';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const { loadPdf } = setup({
      matchups: {
        faced: ['modern-burn'],
        plans: [{ archetypeId: 'modern-burn', guide: saved, learned: learnedBurn.plans[0]?.learned ?? null }],
      },
    });
    await screen.findByRole('table');
    expect(loadPdf).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Download PDF (decklist and guides)' }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    const pdf = new TextDecoder('latin1').decode(new Uint8Array(await (blobs[0] as Blob).arrayBuffer()));
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf.match(/\/Type \/Page /g)).toHaveLength(2);
    const [page1, page2] = [...pdf.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => m[1] ?? '');
    for (const page of [page1, page2]) {
      expect(page).toContain('(TapLens) Tj');
      // The publisher credit: full configured name, its mark, a link to its site (ADR-0037).
      expect(page).toContain('(Built by) Tj');
      expect(page).toContain('(Example S.r.l.) Tj');
      expect(page?.match(/ cm/g)?.length).toBeGreaterThanOrEqual(2); // the TapLens and publisher marks
    }
    expect(pdf.match(/\/URI \(https:\/\/company\.example\.test\)/g)).toHaveLength(2);
    expect(page1).toContain('(Mono Red) Tj');
    expect(page1).toContain('(Kor Firewalker) Tj');
    expect(page1).not.toContain('(Sideboard guide) Tj');
    expect(page2).toContain('(Sideboard guide) Tj');
    expect(page2).toContain('(+2 Kor Firewalker) Tj');
    expect(page2).toContain('(Watch out for Skullcrack) Tj');
  });

  it('asks for a deck first when there is none', () => {
    render(
      <GuidesPanel
        strings={s}
        decks={[]}
        archetypes={seedArchetypes}
        api={{ listMatchups: vi.fn(), saveGuide: vi.fn(), deleteGuide: vi.fn() }}
        formatDate={() => ''}
        publisher="Example"
        publisherUrl="https://company.example.test"
      />,
    );
    expect(screen.getByText('Import a deck first, in Decks.')).toBeInTheDocument();
  });
});

describe('<GuidesPanel /> after an AI import (ADR-0066)', () => {
  it('reads the plans again when the revision changes, keeping unsaved edits', async () => {
    const user = userEvent.setup();
    let plans: DeckMatchups = { faced: [], plans: [] };
    const api = {
      listMatchups: vi.fn(async () => plans),
      saveGuide: vi.fn(),
      deleteGuide: vi.fn(),
    } as unknown as GuidesApi;
    const props = {
      strings: s,
      decks: [monoRed],
      archetypes: seedArchetypes,
      api,
      formatDate: () => '13 December 2026',
      publisher: 'Example S.r.l.',
      publisherUrl: 'https://company.example.test',
    };
    const { rerender } = render(<GuidesPanel {...props} />);
    expect(await screen.findByText(s.planEmpty)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Notes'), 'Mine');
    plans = { faced: [], plans: [{ archetypeId: 'modern-burn', guide: saved, learned: null }] };
    rerender(<GuidesPanel {...props} revision={1} />);
    const table = await screen.findByRole('table', { name: s.planTable });
    expect(within(table).getByRole('row', { name: /Burn/ })).toHaveTextContent('+2 Kor Firewalker');
    expect(screen.getByLabelText('Notes')).toHaveValue('Mine');
    expect(api.listMatchups).toHaveBeenCalledTimes(2);
  });
});
