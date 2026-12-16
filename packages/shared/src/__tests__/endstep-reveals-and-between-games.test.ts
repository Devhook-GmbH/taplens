import { describe, expect, it } from 'vitest';
import { type PublicGameMessage, projectFrame, replayGuard } from '../endstep/protocol.ts';
import { EndstepMatchTracker } from '../endstep/tracker.ts';

/**
 * ADR-0032: opponent cards revealed from hand (Duress, the client's "Revealed" panel), cards seen in
 * earlier games of the match, and this match's swaps between games.
 */

const MAIN = ['Swords to Plowshares', 'Swords to Plowshares', 'Counterspell', 'Counterspell', 'Island'];
const SIDE = ['Red Elemental Blast', 'Red Elemental Blast', 'Duress'];

const setup = () => {
  let tick = 0;
  const t = new EndstepMatchTracker(
    {
      now: () => new Date(Date.UTC(2026, 11, 16, 12, 0, tick++)),
      newId: () => '00000000-0000-4000-8000-000000000001',
    },
    () => undefined,
  );
  t.setViewerSeat('0');
  const play = (...messages: PublicGameMessage[]) => {
    for (const m of messages) t.handle(m);
  };
  const score = (gameNumber: number, wins: [number, number]): PublicGameMessage => ({
    kind: 'score',
    gameNumber,
    gamesPerMatch: 3,
    winsBySeat: wins,
    isMatchOver: false,
    active: true,
    turnNumber: 0,
    activeSeat: '0',
  });
  return { t, play, score };
};
const started: PublicGameMessage = { kind: 'game-started', firstSeat: '0' };
const won = (winnerSeat: string): PublicGameMessage => ({ kind: 'game-outcome', winnerSeat });
const seen = (card: string, revealed = false): PublicGameMessage => ({
  kind: 'card-public',
  seat: '1',
  card,
  ...(revealed ? { revealed: true as const } : {}),
});

/** The reveal the client lists in its "Revealed • 1" panel after the viewer's Duress. */
const duressReveal = (over: object = {}) =>
  JSON.stringify({
    type: 'GAME_EVENT',
    protocolVersion: 1,
    matchId: 'm',
    payload: {
      type: 'CARD_REVEALED',
      gameId: 'g',
      playerIndex: '1',
      playerName: 'Opponent',
      cardName: 'City of Brass',
      cardNames: ['City of Brass'],
      cardIds: [57],
      toZone: 'Hand',
      message: "Duress: Opponent's hand",
      // The copy sent to the player who caused the reveal: not announced again by the client.
      ownerEcho: true,
      sequenceNumber: 1765900000123,
      ...over,
    },
  });
const event = (payload: object) => JSON.stringify({ type: 'GAME_EVENT', protocolVersion: 1, payload });
const messagesOf = (p: ReturnType<typeof projectFrame>) => (p.kind === 'messages' ? p.messages : []);

describe('opponent cards revealed from hand (Duress, the client’s Revealed panel)', () => {
  it('names the revealed card as the opponent’s, even on the echo copy the viewer receives', () => {
    expect(messagesOf(projectFrame(duressReveal()))).toEqual([
      { kind: 'library-touched', seat: '1', reason: 'revealed', fromZone: null, cardIds: [57] },
      { kind: 'card-public', seat: '1', card: 'City of Brass', revealed: true, id: 57 },
    ]);
  });

  it('adds it to the cards seen (revealed until played) and to the classifier’s input', () => {
    const { t, play, score } = setup();
    play(score(1, [0, 0]), started, seen('Lightning Bolt'));
    for (const m of messagesOf(projectFrame(duressReveal()))) t.handle(m);
    expect(t.game?.opponentCards).toEqual(['Lightning Bolt', 'City of Brass']);
    expect(t.game?.opponentRevealed).toEqual(['City of Brass']);
    // Played later: no longer "only revealed".
    for (const m of messagesOf(
      projectFrame(event({ type: 'LAND_PLAYED', cardName: 'City of Brass', playerIndex: '1' })),
    ))
      t.handle(m);
    expect(t.game?.opponentRevealed).toBeUndefined();
    expect(t.game?.opponentCards).toEqual(['Lightning Bolt', 'City of Brass']);
  });

  it('never counts the viewer’s own reveal as the opponent’s', () => {
    const { t, play, score } = setup();
    play(score(1, [0, 0]), started);
    for (const m of messagesOf(projectFrame(duressReveal({ playerIndex: '0', playerName: 'Me' }))))
      t.handle(m);
    expect(t.game?.opponentCards).toEqual([]);
  });

  it('a reveal’s number never drops it nor the game’s later events, and a repeat adds nothing', () => {
    const guard = replayGuard();
    const memory = new Set<number>();
    const at = (n: number, payload: object) =>
      projectFrame(event({ sequenceNumber: n, ...payload }), memory, guard);
    expect(at(10, { type: 'SPELL_CAST', cardName: 'Duress', playerIndex: '0' }).kind).toBe('messages');
    // A hash-like number below the threshold (or an old one) is not a position in the game.
    for (const n of [3_000_000_000, 5]) {
      const p = projectFrame(duressReveal({ sequenceNumber: n }), memory, guard);
      expect(messagesOf(p)).toContainEqual({
        kind: 'card-public',
        seat: '1',
        card: 'City of Brass',
        revealed: true,
        id: 57,
      });
    }
    expect(at(11, { type: 'LAND_PLAYED', cardName: 'Mountain', playerIndex: '1' })).toEqual({
      kind: 'messages',
      messages: [{ kind: 'card-public', seat: '1', card: 'Mountain' }],
    });
    expect(at(11, { type: 'LAND_PLAYED', cardName: 'Mountain', playerIndex: '1' }).kind).toBe('ignored');
    // The same reveal twice, through the tracker: one card.
    const { t, play, score } = setup();
    play(score(1, [0, 0]), started);
    for (let i = 0; i < 2; i++) for (const m of messagesOf(projectFrame(duressReveal()))) t.handle(m);
    expect(t.game?.opponentCards).toEqual(['City of Brass']);
  });

  it('a card named by an effect (VALUE_CHOSEN, e.g. Cabal Therapy) is no card of the opponent', () => {
    const named = event({
      type: 'VALUE_CHOSEN',
      cardName: 'Counterspell',
      playerIndex: '0',
      sequenceNumber: 4,
    });
    expect(projectFrame(named).kind).toBe('ignored');
  });
});

describe('cards seen across a Bo3, told apart by game', () => {
  it('keeps earlier games’ cards with the games they were seen in; the current game’s are plain', () => {
    const { t, play, score } = setup();
    play(score(1, [0, 0]), started, seen('Lightning Bolt'), seen('Goblin Guide'), won('1'), score(2, [0, 1]));
    // Between games 1 and 2: the game just played is the current one.
    expect(t.game).toMatchObject({ phase: 'between', opponentCards: ['Lightning Bolt', 'Goblin Guide'] });
    expect(t.game?.opponentEarlier).toBeUndefined();

    play(started, seen('Goblin Guide'), seen('Price of Progress', true));
    expect(t.game?.opponentCards).toEqual(['Lightning Bolt', 'Goblin Guide', 'Price of Progress']);
    expect(t.game?.opponentEarlier).toEqual([{ name: 'Lightning Bolt', games: [1] }]);

    play(won('0'), score(3, [1, 1]));
    expect(t.game?.phase).toBe('between');
    expect(t.game?.opponentEarlier).toEqual([{ name: 'Lightning Bolt', games: [1] }]);
    play(started, seen('Fireblast'));
    expect(t.game?.opponentEarlier).toEqual([
      { name: 'Lightning Bolt', games: [1] },
      { name: 'Goblin Guide', games: [1, 2] },
      { name: 'Price of Progress', games: [2] },
    ]);
  });
});

describe('this match’s swaps between games', () => {
  it('shows game 2’s swaps once confirmed, keeps them while sideboarding for game 3, then game 3’s', () => {
    const { t, play, score } = setup();
    play(score(1, [0, 0]), started, won('1'), score(2, [0, 1]));
    play({ kind: 'sideboarding', options: [...MAIN, ...SIDE], mainCount: MAIN.length });
    expect(t.game?.swaps).toBeUndefined(); // nothing confirmed yet
    // −2 Counterspell, +2 Red Elemental Blast.
    play({ kind: 'sideboard-submitted', kept: [0, 1, 4, 5, 6] });
    expect(t.game).toMatchObject({
      phase: 'between',
      gameNumber: 2,
      swaps: {
        game: 2,
        in: [{ name: 'Red Elemental Blast', count: 2 }],
        out: [{ name: 'Counterspell', count: 2 }],
      },
    });
    play(score(2, [0, 1]), started, won('0'), score(3, [1, 1]));
    // Sideboarding for game 3: game 2's swaps are what the deck is now.
    const game2 = [
      'Swords to Plowshares',
      'Swords to Plowshares',
      'Island',
      'Red Elemental Blast',
      'Red Elemental Blast',
    ];
    play({
      kind: 'sideboarding',
      options: [...game2, 'Counterspell', 'Counterspell', 'Duress'],
      mainCount: 5,
    });
    expect(t.game).toMatchObject({ gameNumber: 3, swaps: { game: 2 } });
    // Kept as it is: game 3 plays game 2's deck.
    play({ kind: 'sideboard-submitted', kept: null });
    expect(t.game?.swaps).toEqual({
      game: 3,
      in: [{ name: 'Red Elemental Blast', count: 2 }],
      out: [{ name: 'Counterspell', count: 2 }],
    });
  });

  it('a game 1 deck kept for game 2 is a choice too: no swaps', () => {
    const { t, play, score } = setup();
    play(score(1, [0, 0]), started, won('1'), score(2, [0, 1]));
    play({ kind: 'sideboarding', options: [...MAIN, ...SIDE], mainCount: MAIN.length });
    play({ kind: 'sideboard-submitted', kept: null });
    expect(t.game?.swaps).toEqual({ game: 2, in: [], out: [] });
  });
});
