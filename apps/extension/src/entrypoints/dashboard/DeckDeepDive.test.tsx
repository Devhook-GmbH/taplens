import type { CardEntry, Deck, Game, GameResult, Match } from '@taplens/shared';
import { cardPerformance, type GameSample } from '@taplens/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { extensionMessages } from '../../locales';
import { DeckDeepDive, sortCards } from './DeckDeepDive';

const s = extensionMessages.en.dashboard;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TS = '2026-12-01T00:00:00.000Z';
const percent = (rate: number | null) => (rate === null ? '—' : `${Math.round(rate * 100)}%`);

const deck: Deck = {
  id: id(1),
  name: 'Burn',
  format: 'modern',
  mainboard: [
    { name: 'Lightning Bolt', count: 4 },
    { name: 'Rift Bolt', count: 4 },
    { name: 'Skewer the Critics', count: 2 },
  ],
  sideboard: [{ name: 'Kor Firewalker', count: 3 }],
  createdAt: TS,
  updatedAt: TS,
};

const entries = (names: string[]): CardEntry[] => names.map((name) => ({ name, count: 1 }));
let seq = 100;
/** A game recorded by this version: opening hand, mulligans and cards in hand. */
const game = (
  result: GameResult,
  hand: { opening: CardEntry[]; inHand: string[]; mulligans: number },
  onThePlay = true,
): Game => ({
  number: 1,
  onThePlay,
  result,
  opponentCardsSeen: [],
  openingHand: hand.opening,
  mulligans: hand.mulligans,
  ownCardsInHand: entries(hand.inHand),
});
/** A game recorded by an older version: only the wider "cards seen". */
const olderGame = (result: GameResult, seen: string[] | null, onThePlay = true): Game => ({
  number: 1,
  onThePlay,
  result,
  opponentCardsSeen: [],
  ...(seen ? { ownCardsSeen: entries(seen) } : {}),
});
const match = (games: Game[], archetype = 'modern-boros-energy'): Match => ({
  id: id(seq++),
  startedAt: TS,
  format: 'modern',
  deckId: deck.id,
  opponentArchetypeId: archetype,
  games,
  result: games.some((g) => g.result === 'win') ? 'win' : 'loss',
});

const keep7 = [
  { name: 'Lightning Bolt', count: 3 },
  { name: 'Rift Bolt', count: 4 },
];
/**
 * Lightning Bolt in hand in 12 games (10 won), Skewer in 2: a confident row and a muted one. Two
 * hands kept after mulligans (6 and 5), two older games, one game without any card data.
 */
const history: Match[] = [
  ...Array.from({ length: 10 }, () =>
    match([game('win', { opening: keep7, inHand: ['Lightning Bolt', 'Rift Bolt'], mulligans: 0 })]),
  ),
  match([
    game('loss', {
      opening: [
        { name: 'Lightning Bolt', count: 4 },
        { name: 'Skewer the Critics', count: 2 },
      ],
      inHand: ['Lightning Bolt', 'Skewer the Critics'],
      mulligans: 1,
    }),
  ]),
  match(
    [
      game(
        'loss',
        {
          opening: [
            { name: 'Lightning Bolt', count: 3 },
            { name: 'Skewer the Critics', count: 2 },
          ],
          inHand: ['Lightning Bolt', 'Skewer the Critics'],
          mulligans: 2,
        },
        false,
      ),
    ],
    'modern-amulet-titan',
  ),
  match([olderGame('loss', null, false)]),
  match([olderGame('win', ['Skewer the Critics'])]),
  match([olderGame('loss', ['Rift Bolt'])]),
];

const renderDive = (matches: Match[] = history) =>
  render(
    <DeckDeepDive
      s={s}
      deck={deck}
      matches={matches}
      percent={percent}
      archetypeName={(key) => (key === 'modern-amulet-titan' ? 'Amulet Titan' : 'Boros Energy')}
    />,
  );
const row = (name: RegExp) => screen.getByRole('row', { name });

describe('DeckDeepDive', () => {
  it('lists matchups from match results alone (no game results recorded)', async () => {
    const user = userEvent.setup();
    renderDive([
      { ...match([]), result: 'win' },
      { ...match([]), result: 'loss' },
    ]);
    expect(screen.queryByText(/^On the play:/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: s.tabMatchups }));
    const boros = within(screen.getByRole('tabpanel', { name: s.tabMatchups })).getByRole('row', {
      name: /Boros Energy/,
    });
    expect(within(boros).getAllByRole('cell')[0]).toHaveTextContent('2');
  });

  it('says so when the deck has no finished game', () => {
    renderDive([]);
    expect(screen.getByText(s.deepDiveEmpty)).toBeVisible();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });

  it('reports hand coverage, the play/draw split and the win rate by hand kept', () => {
    renderDive();
    expect(screen.getByText('Hands recorded in 12 of 15 games · draws left out of win rates')).toBeVisible();
    expect(screen.getByText(/^On the play: 85% win rate over 13 games/)).toBeInTheDocument();
    expect(screen.getByText(/^On the draw: 0% win rate over 2 games/)).toBeInTheDocument();
    expect(screen.getByText(/^Hand of 7: 100% win rate over 10 games/)).toBeInTheDocument();
    expect(screen.getByText(/^Hand of 6: 0% win rate over 1 games/)).toBeInTheDocument();
    expect(screen.getByText(/^Hand of 5: 0% win rate over 1 games/)).toBeInTheDocument();
    expect(screen.queryByText(s.mulliganMissing)).not.toBeInTheDocument();
  });

  it('shows the opening-hand win rate next to the in-hand one, with sample size and confidence', () => {
    renderDive();
    expect(screen.getByRole('columnheader', { name: s.colOpeningHand })).toBeInTheDocument();
    expect(screen.queryByText(s.openingHandMissing)).not.toBeInTheDocument();
    const [games, opening] = within(row(/Lightning Bolt/)).getAllByRole('cell');
    expect(games).toHaveTextContent('12'); // games in hand
    expect(opening).toHaveTextContent(/^83%/); // in the opening hand of all 12: 10–2
    const bolt = row(/Lightning Bolt/);
    expect(within(bolt).getByText(s.confidenceMedium)).toBeVisible();
    expect(row(/Skewer the Critics/)).toHaveTextContent(s.confidenceLow);
  });

  it('hides low-sample cards on request', async () => {
    const user = userEvent.setup();
    renderDive();
    await user.click(screen.getByRole('checkbox', { name: 'Hide cards under 10 games' }));
    expect(screen.queryByRole('row', { name: /Skewer the Critics/ })).not.toBeInTheDocument();
    expect(row(/Lightning Bolt/)).toBeInTheDocument();
  });

  it('leaves older "cards seen" games out until the player includes them', async () => {
    const user = userEvent.setup();
    renderDive();
    expect(within(row(/Skewer the Critics/)).getAllByRole('cell')[0]).toHaveTextContent('2');
    await user.click(
      screen.getByRole('checkbox', { name: 'Include 2 older games (cards seen, a wider measure)' }),
    );
    expect(within(row(/Skewer the Critics/)).getAllByRole('cell')[0]).toHaveTextContent('3');
  });

  it('filters by play or draw and sorts by a column', async () => {
    const user = userEvent.setup();
    renderDive();
    await user.click(screen.getAllByRole('button', { name: s.onTheDraw })[0] as HTMLElement);
    expect(screen.getAllByRole('button', { name: s.onTheDraw })[0]).toHaveAttribute('aria-pressed', 'true');
    expect(within(row(/Lightning Bolt/)).getAllByRole('cell')[0]).toHaveTextContent('1');

    await user.click(screen.getByRole('button', { name: s.all, pressed: false }));
    const header = screen.getByRole('columnheader', { name: /Card/ });
    await user.click(within(header).getByRole('button'));
    expect(header).toHaveAttribute('aria-sort', 'ascending');
    const names = screen.getAllByRole('rowheader').map((cell) => cell.textContent);
    expect(names).toEqual([...names].sort((a, b) => (a ?? '').localeCompare(b ?? '')));
  });

  it('shows the matchup table in its tab, reachable with the arrow keys', async () => {
    const user = userEvent.setup();
    renderDive();
    screen.getByRole('tab', { name: s.tabCards }).focus();
    await user.keyboard('{ArrowRight}');
    const matchups = screen.getByRole('tab', { name: s.tabMatchups });
    expect(matchups).toHaveFocus();
    expect(matchups).toHaveAttribute('aria-selected', 'true');
    const panel = screen.getByRole('tabpanel', { name: s.tabMatchups });
    expect(within(within(panel).getByRole('row', { name: /Boros Energy/ })).getByText('14')).toBeVisible();
    expect(within(panel).getByRole('row', { name: /Amulet Titan/ })).toBeInTheDocument();
  });

  it('with only older games: says hands are recorded from now on, and offers them apart', () => {
    renderDive([match([olderGame('win', ['Rift Bolt'])]), match([olderGame('loss', ['Lightning Bolt'])])]);
    expect(screen.getByText('Hands recorded in 0 of 2 games · draws left out of win rates')).toBeVisible();
    expect(screen.getByText(s.noCardData)).toBeVisible();
    expect(screen.getByText(s.mulliganMissing)).toBeVisible();
    expect(screen.getByRole('checkbox', { name: /Include 2 older games/ })).not.toBeChecked();
  });

  it('says so when no game of the deck has any card data', () => {
    renderDive([match([olderGame('win', null)])]);
    expect(screen.getByText(s.noCardData)).toBeVisible();
    expect(screen.queryByRole('checkbox', { name: /older games/ })).not.toBeInTheDocument();
  });
});

describe('DeckDeepDive: lands in the opening hand (ADR-0062)', () => {
  const hand = (lands: number) => ({
    opening: [
      { name: 'Mountain', count: lands },
      { name: 'Lightning Bolt', count: 7 - lands },
    ].filter((e) => e.count > 0),
    inHand: [],
    mulligans: 0,
  });

  it('shows the win rate by lands kept once the land types of the hand are known', async () => {
    render(
      <DeckDeepDive
        s={s}
        deck={deck}
        matches={[
          match([game('win', hand(2))]),
          match([game('loss', hand(1))]),
          match([game('win', hand(4))]),
        ]}
        percent={percent}
        archetypeName={() => 'Boros Energy'}
        landTypes={async () => ({ 'Lightning Bolt': false })}
      />,
    );
    const strip = (await screen.findByRole('heading', { name: s.landsTitle })).parentElement as HTMLElement;
    expect(await within(strip).findByText('2 lands')).toBeVisible();
    expect(within(strip).getByText('0–1 lands')).toBeVisible();
    expect(within(strip).getByText('4+ lands')).toBeVisible();
    expect(within(strip).queryByText(s.landsMissing)).not.toBeInTheDocument();
  });

  it('says it fills in when no hand can be counted yet (nothing guessed)', () => {
    render(
      <DeckDeepDive
        s={s}
        deck={deck}
        matches={[match([game('win', hand(2))])]}
        percent={percent}
        archetypeName={() => 'Boros Energy'}
      />,
    );
    expect(screen.getByText(s.landsMissing)).toBeVisible();
  });
});

describe('sortCards', () => {
  const sample = (result: GameResult, inHand: string[]): GameSample => ({
    matchId: 'm',
    number: 1,
    onThePlay: true,
    result,
    archetypeId: null,
    inDeck: new Set(['A', 'B', 'C']),
    inHand: new Set(inHand),
    source: 'hand',
    openingHand: null,
    mulligans: null,
    keptSize: null,
    openingLands: null,
  });

  it('sinks cards without a value to the bottom in both directions', () => {
    const { cards } = cardPerformance([
      sample('win', ['A', 'C']),
      sample('loss', ['B', 'C']),
      sample('win', ['A', 'B', 'C']),
    ]);
    // Δ is null for every card here (samples under 10): ties fall back to the most-in-hand order.
    expect(sortCards(cards, { key: 'delta', dir: 'desc' }).map((c) => c.name)).toEqual(['C', 'A', 'B']);
    // C was in hand in every game: it has no "not drawn" rate and sinks in both directions.
    expect(sortCards(cards, { key: 'notInHandRate', dir: 'asc' }).map((c) => c.name)).toEqual([
      'A',
      'B',
      'C',
    ]);
    expect(sortCards(cards, { key: 'notInHandRate', dir: 'desc' }).at(-1)?.name).toBe('C');
  });
});
