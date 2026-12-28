import type { Deck, MatchupPlan, SideboardGuide } from '@taplens/shared';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pickOption } from '../../components/test-utils';
import type { GuideImportInput, GuideImportResult } from '../../lib/decks/guide-service';
import { seedArchetypes } from '../../lib/metagame/seed';
import { extensionMessages } from '../../locales';
import { type GuideImportApi, GuideImportPanel } from './GuideImportPanel';

const s = extensionMessages.en.dashboard;
const TS = '2026-12-01T00:00:00.000Z';
const monoRed: Deck = {
  id: '00000000-0000-4000-8000-0000000000d1',
  name: 'Mono Red',
  format: 'modern',
  mainboard: [
    { name: 'Lava Spike', count: 4 },
    { name: 'Rift Bolt', count: 4 },
    { name: 'Mountain', count: 20 },
  ],
  sideboard: [
    { name: 'Kor Firewalker', count: 3 },
    { name: 'Smash to Smithereens', count: 2 },
  ],
  createdAt: TS,
  updatedAt: '2026-12-02T00:00:00.000Z',
};
const hammer: Deck = {
  ...monoRed,
  id: '00000000-0000-4000-8000-0000000000d2',
  name: 'Hammer Time',
  mainboard: [{ name: 'Colossus Hammer', count: 4 }],
  sideboard: [{ name: 'Wear // Tear', count: 2 }],
  updatedAt: TS,
};
const deadpool: Deck = {
  ...monoRed,
  id: '00000000-0000-4000-8000-0000000000d3',
  name: 'Deadpool',
  format: 'commander',
  sideboard: [],
};
const savedBurn: SideboardGuide = {
  id: '00000000-0000-4000-8000-0000000000aa',
  deckId: monoRed.id,
  opponentArchetypeId: 'modern-burn',
  plan: { in: [{ name: 'Kor Firewalker', count: 2 }], out: [{ name: 'Lava Spike', count: 2 }] },
  notes: '',
  updatedAt: TS,
};
const CUSTOM = 'custom:modern:pox00001';

const fenced = (matchups: unknown[], deck = 'Mono Red') =>
  `Here you go:\n\`\`\`json\n${JSON.stringify({ deck, matchups }, null, 2)}\n\`\`\`\nGood luck!`;
const burnRow = {
  opponent: 'Burn',
  in: [{ name: 'Kor Firewalker', count: 3 }],
  out: [{ name: 'Rift Bolt', count: 3 }],
  notes: 'Race them.',
};
const murktideRow = {
  opponent: 'UR Murktide',
  in: [{ name: 'smash to smithereens', count: 2 }],
  out: [{ name: 'Lava Spike', count: 2 }],
};
const poxRow = {
  opponent: 'Pox',
  in: [{ name: 'Kor Firewalker', count: 1 }],
  out: [{ name: 'Lava Spike', count: 1 }],
};
const badRow = {
  opponent: 'Tron',
  in: [{ name: 'Leyline of Sanctity', count: 2 }],
  out: [{ name: 'Kor Firewalker', count: 1 }],
};

const setup = ({
  decks = [monoRed, hammer],
  plans = [{ archetypeId: 'modern-burn', guide: savedBurn, learned: null }],
  result,
  added = { id: CUSTOM },
  withCustom = true,
}: {
  decks?: Deck[];
  plans?: MatchupPlan[];
  result?: GuideImportResult;
  added?: { id: string } | null;
  withCustom?: boolean;
} = {}) => {
  const api = {
    listMatchups: vi.fn(async (deckId: string) => ({ plans: deckId === monoRed.id ? plans : [] })),
    importGuides: vi.fn(
      async (input: GuideImportInput): Promise<GuideImportResult> =>
        result ?? { ok: true, saved: input.guides.length },
    ),
    ...(withCustom ? { addCustomArchetype: vi.fn(async () => added) } : {}),
  } satisfies GuideImportApi;
  const onImported = vi.fn();
  const onOpenGuides = vi.fn();
  render(
    <GuideImportPanel
      s={s}
      locale="en"
      decks={decks}
      archetypes={seedArchetypes}
      api={api}
      onImported={onImported}
      onOpenGuides={onOpenGuides}
    />,
  );
  return { api, onImported, onOpenGuides, user: userEvent.setup() };
};

const answerBox = () => screen.getByLabelText(s.aiAnswer);
const paste = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
  await user.click(answerBox());
  await user.paste(text);
  await user.click(screen.getByRole('button', { name: s.aiCheck }));
};
const steps = () => within(screen.getByRole('list', { name: s.aiStepsLabel }));
const currentStep = () =>
  steps()
    .getAllByRole('listitem')
    .find((li) => li.getAttribute('aria-current') === 'step')?.textContent;
const row = (opponent: string) =>
  screen.getByRole('checkbox', { name: `Import the guide vs ${opponent}` }).closest('li') as HTMLElement;

afterEach(() => vi.restoreAllMocks());

describe('<GuideImportPanel /> onboarding and prompt', () => {
  it('shows the four steps, scoped to one deck, and copies a prompt written for it', async () => {
    const { user } = setup();
    // After userEvent.setup(), which installs its own clipboard.
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    expect(screen.getByRole('heading', { name: s.aiTitle })).toBeInTheDocument();
    expect(steps().getAllByRole('listitem')).toHaveLength(4);
    expect(currentStep()).toContain(s.aiStep1);
    expect(screen.getByRole('combobox', { name: 'Deck' })).toHaveTextContent('Mono Red');

    await user.click(screen.getByRole('button', { name: s.aiCopyPrompt }));
    // The button says it; the full sentence is read out, and nothing below moves.
    expect(screen.getByRole('button', { name: s.aiCopiedShort })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(s.aiCopied);
    expect(screen.getByRole('status')).toHaveClass('sr-only');
    const prompt = writeText.mock.calls[0]?.[0] ?? '';
    expect(prompt).toContain('My deck: "Mono Red" (Modern)');
    expect(prompt).toContain('Sideboard:\n3 Kor Firewalker\n2 Smash to Smithereens');
    expect(prompt).toContain('Izzet Murktide');
    expect(prompt).not.toContain('Edgar Markov'); // another format's archetypes stay out
    expect(currentStep()).toContain(s.aiStep2);
    // The prompt is also there to read (and to copy by hand).
    expect(screen.getByLabelText(s.aiShowPrompt)).toHaveValue(prompt);
  });

  it('opens the prompt for a manual copy when the browser blocks the clipboard', async () => {
    const { user } = setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(
      new DOMException('denied', 'NotAllowedError'),
    );
    await user.click(screen.getByRole('button', { name: s.aiCopyPrompt }));
    expect(screen.getByRole('status')).toHaveTextContent(s.aiCopyFailed);
    expect(screen.getByRole('status')).not.toHaveClass('sr-only');
    expect(screen.getByRole('button', { name: s.aiCopyPrompt })).toBeInTheDocument();
    expect(screen.getByLabelText(s.aiShowPrompt)).toBeVisible();
  });

  it('asks for a deck first, and says when the deck has no sideboard', async () => {
    setup({ decks: [] });
    expect(screen.getByText(s.guideNoDeck)).toBeInTheDocument();
  });

  it('offers nothing to copy for a deck without a sideboard', async () => {
    const { api } = setup({ decks: [deadpool] });
    await waitFor(() => expect(api.listMatchups).toHaveBeenCalledWith(deadpool.id));
    await act(async () => undefined);
    expect(screen.getByText(s.aiNoSideboard)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: s.aiCopyPrompt })).not.toBeInTheDocument();
  });
});

describe('<GuideImportPanel /> errors and recovery', () => {
  it('explains prose, cut-off and malformed answers, and clears the error on edit', async () => {
    const { user, api } = setup();
    await user.click(screen.getByRole('button', { name: s.aiCheck }));
    expect(screen.getByRole('alert')).toHaveTextContent(s.aiErrEmpty);

    await paste(user, 'Bring in 3 Kor Firewalker against Burn.');
    expect(screen.getByRole('alert')).toHaveTextContent(s.aiErrNoJson);
    expect(answerBox()).toHaveAttribute('aria-invalid', 'true');
    expect(answerBox()).toHaveAccessibleDescription(s.aiErrNoJson);
    expect(currentStep()).toContain(s.aiStep3);

    await user.clear(answerBox());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await paste(user, '{"matchups": [{"opponent": "Burn", "in": [');
    expect(screen.getByRole('alert')).toHaveTextContent(s.aiErrTruncated);

    await user.clear(answerBox());
    await paste(user, '{\n"matchups": [\n{"opponent" "Burn"}]}');
    expect(screen.getByRole('alert')).toHaveTextContent(/malformed near line 3, column \d+/);
    expect(api.importGuides).not.toHaveBeenCalled();
  });

  it('lists schema problems by path', async () => {
    const { user } = setup();
    await paste(
      user,
      JSON.stringify({ matchups: [{ opponent: 'Burn', in: [{ name: 'Kor Firewalker', count: 0 }] }] }),
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(s.aiErrSchema);
    expect(within(alert).getByText('matchups[0].in[0].count: out of range or too long')).toBeInTheDocument();
    expect(within(alert).getByText('matchups[0].out: missing')).toBeInTheDocument();
  });
});

describe('<GuideImportPanel /> preview and confirm', () => {
  it('previews every matchup, imports only what is ready and ticked, into the selected deck', async () => {
    const { user, api, onImported, onOpenGuides } = setup();
    await paste(user, fenced([burnRow, murktideRow, poxRow, badRow]));

    expect(screen.getByRole('heading', { name: s.aiPreview })).toHaveFocus();
    expect(currentStep()).toContain(s.aiStep4);
    // The counter matches the import button: selected first, then what could be.
    expect(screen.getByText('1 selected · 2 of 4 ready')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import 1 guide' })).toBeInTheDocument();

    // Burn: a saved guide is there — shown in its own box, replaced only if the player opts in.
    const burn = row('Burn');
    expect(within(burn).getByText(s.aiStatusReplace)).toBeInTheDocument();
    const savedBox = within(burn).getByText(s.aiSavedNow).parentElement as HTMLElement;
    expect(savedBox).toHaveTextContent('+2 Kor Firewalker');
    expect(savedBox).toHaveTextContent('−2 Lava Spike');
    expect(within(burn).getByRole('checkbox')).not.toBeChecked();
    // An exact match is plain text with "Change", not a dropdown.
    expect(within(burn).queryByRole('combobox')).not.toBeInTheDocument();
    expect(within(burn).getByText('Race them.')).toBeInTheDocument();

    // Murktide: matched through the guild name, the card spelled as the deck spells it.
    const murktide = row('UR Murktide');
    expect(within(murktide).getByText(s.aiStatusNew)).toBeInTheDocument();
    expect(within(murktide).getByText('Izzet Murktide')).toBeInTheDocument();
    expect(within(murktide).queryByRole('combobox')).not.toBeInTheDocument();
    expect(within(murktide).getByText('Smash to Smithereens')).toBeInTheDocument();
    expect(within(murktide).getByRole('checkbox')).toBeChecked();

    // Pox: not in the catalogue — the player names it (a new opponent deck name) or skips it.
    const pox = row('Pox');
    expect(within(pox).getByText(s.aiStatusPick)).toBeInTheDocument();
    expect(within(pox).getByRole('checkbox')).toBeDisabled();
    await pickOption(user, within(pox).getByRole('combobox'), 'New opponent deck: Pox');
    expect(within(row('Pox')).getByRole('checkbox')).toBeChecked();

    // Tron: cards the deck cannot play this way block the row, with the reason per card.
    const tron = row('Tron');
    expect(within(tron).getByText(s.aiStatusCards)).toBeInTheDocument();
    expect(within(tron).getByText('Leyline of Sanctity: not in this deck')).toBeInTheDocument();
    expect(
      within(tron).getByText('Kor Firewalker: in your sideboard, not your main deck'),
    ).toBeInTheDocument();
    expect(within(tron).getByRole('checkbox')).toBeDisabled();
    expect(within(tron).queryByRole('combobox')).not.toBeInTheDocument();

    await user.click(within(row('Burn')).getByRole('checkbox'));
    expect(screen.getByText('3 selected · 3 of 4 ready')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Import 3 guides' }));

    expect(api.addCustomArchetype).toHaveBeenCalledWith({ name: 'Pox', format: 'modern' });
    expect(api.importGuides).toHaveBeenCalledWith({
      deckId: monoRed.id,
      guides: [
        {
          opponentArchetypeId: 'modern-burn',
          plan: { in: burnRow.in, out: burnRow.out },
          notes: 'Race them.',
        },
        {
          opponentArchetypeId: 'modern-murktide',
          plan: { in: [{ name: 'Smash to Smithereens', count: 2 }], out: murktideRow.out },
          notes: '',
        },
        { opponentArchetypeId: CUSTOM, plan: { in: poxRow.in, out: poxRow.out }, notes: '' },
      ],
    });
    const done = screen.getByRole('status');
    expect(done).toHaveTextContent('3 guides imported for Mono Red.');
    expect(done).toHaveFocus();
    expect(onImported).toHaveBeenCalledWith(true);
    await user.click(screen.getByRole('button', { name: s.aiOpenGuides }));
    expect(onOpenGuides).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: s.aiAgain }));
    expect(answerBox()).toHaveValue('');
  });

  it('"Change" turns an exact match into a dropdown, focused, and the choice is kept', async () => {
    const { user, api } = setup();
    await paste(user, fenced([murktideRow]));
    const change = within(row('UR Murktide')).getByRole('button', {
      name: 'Change the archetype for UR Murktide',
    });
    expect(change).toHaveTextContent(s.aiChange);
    await user.click(change);
    const select = within(row('UR Murktide')).getByRole('combobox', { name: 'Archetype for UR Murktide' });
    expect(select).toHaveFocus();
    expect(select).toHaveTextContent('Izzet Murktide');
    await pickOption(user, select, 'Izzet Prowess');
    expect(within(row('UR Murktide')).getByRole('combobox')).toHaveTextContent('Izzet Prowess');
    await user.click(screen.getByRole('button', { name: 'Import 1 guide' }));
    expect(api.importGuides).toHaveBeenCalledWith(
      expect.objectContaining({
        guides: [expect.objectContaining({ opponentArchetypeId: 'modern-izzet-prowess' })],
      }),
    );
  });

  it('shows a refusal under the buttons, so the button just pressed never moves', async () => {
    const { user } = setup({ result: { ok: false, reason: 'cards' } });
    await paste(user, fenced([murktideRow]));
    const button = screen.getByRole('button', { name: 'Import 1 guide' });
    await user.click(button);
    const alert = screen.getByRole('alert');
    expect(button.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('never carries a preview to another deck', async () => {
    const { user, api } = setup();
    await paste(user, fenced([murktideRow]));
    expect(screen.getByRole('heading', { name: s.aiPreview })).toBeInTheDocument();
    await pickOption(user, screen.getByRole('combobox', { name: 'Deck' }), 'Hammer Time');
    expect(screen.queryByRole('heading', { name: s.aiPreview })).not.toBeInTheDocument();
    expect(answerBox()).toHaveValue('');
    expect(api.importGuides).not.toHaveBeenCalled();
  });

  it('warns about an answer for another deck and repaired JSON; back keeps the answer', async () => {
    const { user } = setup();
    const text = '{“deck”: “Hammer Time”, “matchups”: [{“opponent”: “Burn”, “in”: [], “out”: [],},]}';
    await paste(user, text);
    expect(screen.getByText(/written for “Hammer Time”, not Mono Red/)).toBeInTheDocument();
    expect(screen.getByText(s.aiRepaired)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: s.aiBack }));
    expect(answerBox()).toHaveValue(text);
    expect(answerBox()).toHaveFocus();
  });

  it('marks a guide already saved as such, and duplicate opponents as blocked', async () => {
    const { user } = setup({ withCustom: false });
    const same = { opponent: 'Burn', in: savedBurn.plan.in, out: savedBurn.plan.out };
    await paste(user, fenced([same, { ...murktideRow, opponent: 'Burn deck' }, poxRow]));
    expect(within(row('Burn')).getByText(s.aiStatusSame)).toBeInTheDocument();
    expect(screen.getByText(s.aiStatusDuplicate)).toBeInTheDocument();
    // Without the custom names, no "new name" option.
    await user.click(within(row('Pox')).getByRole('combobox'));
    expect(screen.queryByRole('option', { name: /New opponent deck/ })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Import 0 guides' })).toBeDisabled();
  });

  it('reports a refused import and stays on the preview', async () => {
    const { user } = setup({ result: { ok: false, reason: 'cards' } });
    await paste(user, fenced([murktideRow]));
    await user.click(screen.getByRole('button', { name: 'Import 1 guide' }));
    expect(screen.getByRole('alert')).toHaveTextContent(s.aiFailCards);
    expect(screen.getByRole('heading', { name: s.aiPreview })).toBeInTheDocument();
  });

  it.each([
    ['archetype', s.aiFailArchetype],
    ['no-deck', s.guideNoDeck],
    ['invalid', s.planSaveError],
  ] as const)('explains a refusal for %s', async (reason, text) => {
    const { user } = setup({ result: { ok: false, reason } });
    await paste(user, fenced([murktideRow]));
    await user.click(screen.getByRole('button', { name: 'Import 1 guide' }));
    expect(screen.getByRole('alert')).toHaveTextContent(text);
  });

  it('sends the player back when a new name turns out to have a guide, or cannot be added', async () => {
    const taken = setup({ added: { id: 'modern-burn' } });
    await paste(taken.user, fenced([poxRow]));
    await pickOption(taken.user, within(row('Pox')).getByRole('combobox'), 'New opponent deck: Pox');
    await taken.user.click(screen.getByRole('button', { name: 'Import 1 guide' }));
    expect(screen.getByRole('alert')).toHaveTextContent(s.aiFailArchetype);
    expect(taken.api.importGuides).not.toHaveBeenCalled();
    expect(within(row('Pox')).getByText(s.aiStatusReplace)).toBeInTheDocument();
  });

  it('reports a new name the background refused', async () => {
    const { user, api } = setup({ added: null });
    await paste(user, fenced([poxRow]));
    await pickOption(user, within(row('Pox')).getByRole('combobox'), 'New opponent deck: Pox');
    await user.click(screen.getByRole('button', { name: 'Import 1 guide' }));
    expect(screen.getByRole('alert')).toHaveTextContent(s.aiFailArchetype);
    expect(api.importGuides).not.toHaveBeenCalled();
  });
});
