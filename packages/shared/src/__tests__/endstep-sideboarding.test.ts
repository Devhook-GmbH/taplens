import { describe, expect, it } from 'vitest';
import { MatchSession, type SessionEvent } from '../domain/match-session.ts';
import { OwnLibraryTracker } from '../endstep/own-library.ts';
import type { PublicGameMessage } from '../endstep/protocol.ts';
import { EndstepMatchTracker, sideboardDiff } from '../endstep/tracker.ts';
import { MatchSchema } from '../schemas/match.ts';

const MAIN = ['Thoughtcast', 'Thoughtcast', 'Galvanic Blast', 'Galvanic Blast', 'Myr Enforcer', 'Island'];
const SIDE = ['Pyroblast', 'Pyroblast', 'Duress'];

const setup = () => {
  const events: SessionEvent[] = [];
  let tick = 0;
  const t = new EndstepMatchTracker(
    {
      now: () => new Date(Date.UTC(2026, 11, 15, 12, 0, tick++)),
      newId: () => '00000000-0000-4000-8000-000000000001',
    },
    (e) => events.push(e),
  );
  t.setViewerSeat('0');
  const play = (...messages: PublicGameMessage[]) => {
    for (const m of messages) t.handle(m);
  };
  const score = (gameNumber: number, wins: [number, number]): Score => ({
    kind: 'score',
    gameNumber,
    gamesPerMatch: 3,
    winsBySeat: wins,
    isMatchOver: false,
    active: true,
    turnNumber: 0,
    activeSeat: '0',
  });
  return { t, events, play, score };
};

type Score = Extract<PublicGameMessage, { kind: 'score' }>;
const won = (winnerSeat: string): PublicGameMessage => ({ kind: 'game-outcome', winnerSeat });
const started: PublicGameMessage = { kind: 'game-started', firstSeat: '0' };

describe('the viewer’s deck as the client shows it (ADR-0025)', () => {
  it('takes the registered main deck and the format from the match details', () => {
    const { t, play, score } = setup();
    expect(t.format).toBeNull();
    play({ kind: 'match-format', format: 'pauper' });
    expect(t.format).toBe('pauper'); // before any game
    play({ kind: 'own-decklist', mainboard: [{ name: 'Thoughtcast', count: 4 }] }, score(1, [0, 0]));
    expect(t.clientDeck).toEqual({
      mainboard: [{ name: 'Thoughtcast', count: 4 }],
      sideboard: [],
      source: 'match',
    });
    expect(t.currentMain).toEqual([{ name: 'Thoughtcast', count: 4 }]);
  });

  it('learns the whole deck from game 1’s sideboarding prompt, and records the real swaps', () => {
    const { t, events, play, score } = setup();
    play(score(1, [0, 0]), started, won('0'), score(1, [1, 0]));
    play({ kind: 'sideboarding', options: [...MAIN, ...SIDE], mainCount: MAIN.length }, score(2, [1, 0]));
    // Between games, until the answer: game 1's list is shown.
    expect(t.currentMain).toHaveLength(4);
    expect(t.clientDeck).toEqual({
      mainboard: [
        { name: 'Thoughtcast', count: 2 },
        { name: 'Galvanic Blast', count: 2 },
        { name: 'Myr Enforcer', count: 1 },
        { name: 'Island', count: 1 },
      ],
      sideboard: [
        { name: 'Pyroblast', count: 2 },
        { name: 'Duress', count: 1 },
      ],
      source: 'sideboarding',
    });
    // −2 Galvanic Blast, +2 Pyroblast: every position but 2 and 3, plus 6 and 7.
    play({ kind: 'sideboard-submitted', kept: [0, 1, 4, 5, 6, 7] }, score(2, [1, 0]), started);
    expect(t.currentMain).toEqual([
      { name: 'Thoughtcast', count: 2 },
      { name: 'Myr Enforcer', count: 1 },
      { name: 'Island', count: 1 },
      { name: 'Pyroblast', count: 2 },
    ]);
    play(won('0'));
    const [done] = events;
    if (done?.type !== 'match-completed') throw new Error('expected a completed match');
    expect(MatchSchema.parse(done.match).games[1]?.sideboardPlan).toEqual({
      in: [{ name: 'Pyroblast', count: 2 }],
      out: [{ name: 'Galvanic Blast', count: 2 }],
    });
    expect(t.clientDeck).toBeNull(); // the next match brings its own deck
    expect(t.format).toBeNull();
  });

  it('a decline keeps the main deck; a later prompt tells a game whose answer was missed', () => {
    const { events, play, score } = setup();
    play({
      kind: 'own-decklist',
      mainboard: [
        { name: 'Thoughtcast', count: 2 },
        { name: 'Island', count: 1 },
      ],
    });
    play(score(1, [0, 0]), started, won('1'));
    play({ kind: 'sideboarding', options: ['Thoughtcast', 'Thoughtcast', 'Island', 'Duress'], mainCount: 3 });
    play({ kind: 'sideboard-submitted', kept: null }, score(2, [0, 1]), started, won('0'));
    // Game 3's prompt shows game 2's main deck (its answer was a decline: unchanged).
    play({ kind: 'sideboarding', options: ['Thoughtcast', 'Thoughtcast', 'Island', 'Duress'], mainCount: 3 });
    play({ kind: 'sideboard-submitted', kept: [0, 1, 3] }, score(3, [1, 1]), started, won('0'));
    const [done] = events;
    if (done?.type !== 'match-completed') throw new Error('expected a completed match');
    expect(done.match.games.map((g) => g.sideboardPlan)).toEqual([
      undefined,
      { in: [], out: [] },
      { in: [{ name: 'Duress', count: 1 }], out: [{ name: 'Island', count: 1 }] },
    ]);
  });

  it('ignores an answer without an open prompt, and positions beyond it', () => {
    const { t, play, score } = setup();
    play(score(1, [0, 0]), started, won('0'));
    play({ kind: 'sideboard-submitted', kept: null }); // DECLINE of something else
    play({ kind: 'sideboarding', options: ['Island', 'Duress'], mainCount: 1 });
    play({ kind: 'sideboard-submitted', kept: [0, 9] }, score(2, [1, 0]));
    expect(t.currentMain).toEqual([{ name: 'Island', count: 1 }]); // game 1's, shown
    expect(t.libraryView(null)).toEqual({ status: 'unavailable', reason: 'no-deck' }); // no list for game 2
  });

  it('closes the prompt when the next game starts: a later DECLINE is another choice, never sideboarding', () => {
    const { t, play, score } = setup();
    play({ kind: 'own-decklist', mainboard: [{ name: 'Island', count: 1 }] });
    play(score(1, [0, 0]), started, won('1'));
    play({ kind: 'sideboarding', options: ['Island', 'Duress'], mainCount: 1 });
    expect(t.sideboardingFor).toBe(2);
    // The answer was missed; game 2 starts, and an in-game choice is declined.
    play(score(2, [0, 1]), started);
    expect(t.sideboardingFor).toBeNull();
    play({ kind: 'sideboard-submitted', kept: null });
    expect(t.libraryView(null)).toEqual({ status: 'unavailable', reason: 'no-deck' }); // no invented list
  });

  it('game 2 plays the submitted deck when the score names game 2 before the prompt (active, last turn set)', () => {
    // Live Bo3 2026-12-17 (BW Control vs Aluren): game 2 showed game 1's list, game 3 the sided one. A state
    // between games that already named game 2 (ACTIVE, turn 5) opened game 2 early; the prompt then read as
    // game 2's and the answer was filed under game 3.
    const { t, play, score } = setup();
    play({ kind: 'own-decklist', mainboard: [{ name: 'Island', count: 2 }] });
    play(score(1, [0, 0]), started, won('1'));
    play({
      kind: 'score',
      gameNumber: 2,
      gamesPerMatch: 3,
      winsBySeat: [0, 1],
      isMatchOver: false,
      active: true,
      turnNumber: 5,
      activeSeat: '0',
    });
    play({ kind: 'sideboarding', options: ['Island', 'Island', 'Duress'], mainCount: 2 });
    expect(t.sideboardingFor).toBe(2);
    play({ kind: 'sideboard-submitted', kept: [0, 2] }, score(2, [0, 1]), started);
    expect(t.currentMain).toEqual([
      { name: 'Island', count: 1 },
      { name: 'Duress', count: 1 },
    ]);
  });

  it('a game 1 conceded before its first turn: game 2 is numbered 2 and plays the submitted deck', () => {
    // Live Bo3 2026-12-18: game 1 conceded at once (no turn, its start event sent before the game socket
    // attached), sideboarded, game 2 started: the overlay said "Game 1" with no sideboarding shown.
    const { t, events, play } = setup();
    const state = (gameNumber: number, wins: [number, number], gamesPlayed: number): Score => ({
      kind: 'score',
      gameNumber,
      gamesPerMatch: 3,
      winsBySeat: wins,
      gamesPlayed,
      isMatchOver: false,
      active: true,
      turnNumber: 0,
      activeSeat: '1',
    });
    play({ kind: 'own-decklist', mainboard: [{ name: 'Island', count: 2 }] });
    play(state(1, [0, 0], 0), won('1'), state(2, [0, 1], 1));
    play({ kind: 'sideboarding', options: ['Island', 'Island', 'Duress'], mainCount: 2 });
    expect(t.sideboardingFor).toBe(2);
    play({ kind: 'sideboard-submitted', kept: [0, 2] }, started);
    expect(t.game).toMatchObject({ gameNumber: 2, phase: 'playing', swaps: { game: 2 } });
    expect(t.game?.swaps).toMatchObject({
      in: [{ name: 'Duress', count: 1 }],
      out: [{ name: 'Island', count: 1 }],
    });
    expect(t.currentMain).toEqual([
      { name: 'Island', count: 1 },
      { name: 'Duress', count: 1 },
    ]);
    play(won('1'), { ...state(2, [0, 2], 2), isMatchOver: true, active: false });
    const [done] = events;
    if (done?.type !== 'match-completed') throw new Error('expected a completed match');
    const match = MatchSchema.parse(done.match);
    expect(match.result).toBe('loss');
    expect(match.games.map((g) => [g.number, g.result, g.sideboardPlan?.in.length])).toEqual([
      [2, 'loss', 1],
    ]);
  });

  it('a game opened early by a state, then started: one game 2, never a phantom game 3', () => {
    const { t, play, score } = setup();
    play({ kind: 'own-decklist', mainboard: [{ name: 'Island', count: 2 }] });
    play(score(1, [0, 0]), started, won('1'));
    // Between games: ACTIVE, game 1's last turn, the score already naming game 2.
    play({ ...score(2, [0, 1]), turnNumber: 5, activeSeat: '1' });
    play({ kind: 'sideboarding', options: ['Island', 'Island', 'Duress'], mainCount: 2 });
    play({ kind: 'sideboard-submitted', kept: [0, 2] }, { kind: 'game-started', firstSeat: '1' });
    expect(t.game).toMatchObject({ gameNumber: 2, onThePlay: false, swaps: { game: 2 } });
  });

  it('an answer withdrawn and sent again replaces the first; a turn closes the prompt', () => {
    const { t, play, score } = setup();
    play({ kind: 'own-decklist', mainboard: [{ name: 'Island', count: 2 }] });
    play(score(1, [0, 0]), started, won('1'), score(2, [0, 1]));
    const prompt: PublicGameMessage = {
      kind: 'sideboarding',
      options: ['Island', 'Island', 'Duress'],
      mainCount: 2,
    };
    play(prompt, { kind: 'sideboard-submitted', kept: [0, 1] });
    // Withdrawn and sent again (the submitted prompt itself is never projected): −1 Island, +1 Duress.
    play({ kind: 'sideboard-submitted', kept: [0, 2] });
    // Game 2's start event was missed: its first turn still ends sideboarding.
    play({ kind: 'turn-began', seat: '0', turnNumber: 1 });
    expect(t.sideboardingFor).toBeNull();
    play({ kind: 'sideboard-submitted', kept: null }); // an in-game DECLINE
    expect(t.currentMain).toEqual([
      { name: 'Island', count: 1 },
      { name: 'Duress', count: 1 },
    ]);
    expect(t.game).toMatchObject({ gameNumber: 2, swaps: { game: 2, in: [{ name: 'Duress', count: 1 }] } });
  });

  it('a prompt read before any score never becomes game 1’s list: cards put back are no swap (ADR-0059)', () => {
    // Game 2 was played −2 Galvanic Blast +2 Pyroblast; for game 3 the player puts the Blasts back.
    const game2Main = ['Thoughtcast', 'Thoughtcast', 'Myr Enforcer', 'Island', 'Pyroblast', 'Pyroblast'];
    const game2Side = ['Galvanic Blast', 'Galvanic Blast', 'Duress'];
    const game3Prompt: PublicGameMessage = {
      kind: 'sideboarding',
      options: [...game2Main, ...game2Side],
      mainCount: game2Main.length,
    };
    const backToGame1: PublicGameMessage = { kind: 'sideboard-submitted', kept: [0, 1, 2, 3, 6, 7] };

    // A page reloaded between games 2 and 3: the prompt comes in a delta before the first full state.
    const reloaded = setup();
    reloaded.play(game3Prompt, backToGame1);
    expect(reloaded.t.clientDeck).toBeNull(); // never game 1's deck
    expect(reloaded.t.sideboardingFor).toBeNull(); // the game it prepares is not known yet…
    expect(reloaded.t.sideboardingOpen).toBe(true);
    reloaded.play({ ...reloaded.score(3, [1, 1]), gamesPlayed: 2, active: false }, started);
    // …until the score: game 3's list, no swaps invented against a game 1 never seen.
    expect(reloaded.t.currentMain).toEqual([
      { name: 'Thoughtcast', count: 2 },
      { name: 'Myr Enforcer', count: 1 },
      { name: 'Island', count: 1 },
      { name: 'Galvanic Blast', count: 2 },
    ]);
    expect(reloaded.t.game?.swaps).toBeUndefined();

    // The registered list known (match details): game 3 = game 1's list, recorded as no swap at all.
    const registered = setup();
    registered.play(
      {
        kind: 'own-decklist',
        mainboard: [
          { name: 'Thoughtcast', count: 2 },
          { name: 'Galvanic Blast', count: 2 },
          { name: 'Myr Enforcer', count: 1 },
          { name: 'Island', count: 1 },
        ],
      },
      game3Prompt,
      backToGame1,
      { ...registered.score(3, [1, 1]), gamesPlayed: 2, active: false },
      started,
    );
    expect(registered.t.game).toMatchObject({ gameNumber: 3, swaps: { game: 3, in: [], out: [] } });
  });

  it('forgets the client deck in spectator mode', () => {
    const { t, play } = setup();
    play({ kind: 'own-decklist', mainboard: [{ name: 'Island', count: 1 }] });
    t.setSpectator();
    expect(t.clientDeck).toBeNull();
    expect(t.currentMain).toBeNull();
    t.linkDeck({ deckId: '00000000-0000-4000-8000-000000000002', link: 'exact' }); // ignored
  });

  it('links the match to the reconciled deck, even before the first game', () => {
    const { t, events, play, score } = setup();
    t.linkDeck({
      deckId: '00000000-0000-4000-8000-000000000002',
      link: 'variant',
      revisionId: '00000000-0000-4000-8000-000000000003',
    });
    play(score(1, [0, 0]), started, won('0'), score(2, [1, 0]), started, won('0'));
    const [done] = events;
    if (done?.type !== 'match-completed') throw new Error('expected a completed match');
    expect(done.match).toMatchObject({
      deckId: '00000000-0000-4000-8000-000000000002',
      deckLink: 'variant',
      deckRevisionId: '00000000-0000-4000-8000-000000000003',
    });
  });
});

describe('sideboardDiff', () => {
  it('compares names loosely and sorts by copies', () => {
    expect(
      sideboardDiff(
        new Map([
          ['Lightning Bolt', 4],
          ['Fable of the Mirror-Breaker // Reflection of Kiki-Jiki', 2],
        ]),
        new Map([
          ['lightning bolt', 1],
          ['Fable of the Mirror-Breaker', 2],
          ['Pyroblast', 3],
        ]),
      ),
    ).toEqual({ in: [{ name: 'Pyroblast', count: 3 }], out: [{ name: 'Lightning Bolt', count: 3 }] });
  });
});

describe('MatchSession sideboard plans and deck links', () => {
  const session = () =>
    new MatchSession({
      now: () => new Date(Date.UTC(2026, 11, 15)),
      newId: () => '00000000-0000-4000-8000-000000000009',
    });

  it('bounds plans, never on game 1, and replaces an earlier link’s revision', () => {
    const s = session();
    s.observe({ type: 'game-started', onThePlay: true });
    s.observe({
      type: 'deck',
      deckId: '00000000-0000-4000-8000-000000000002',
      link: 'variant',
      revisionId: '00000000-0000-4000-8000-000000000003',
    });
    s.observe({ type: 'deck', deckId: '00000000-0000-4000-8000-000000000004', link: 'exact' });
    s.observe({ type: 'deck', deckId: '', link: 'exact' });
    s.observe({ type: 'sideboard', gameNumber: 1, plan: { in: [{ name: 'X', count: 1 }], out: [] } });
    const many = Array.from({ length: 40 }, (_, i) => ({ name: ` Card ${i} `, count: 999 }));
    s.observe({ type: 'sideboard', gameNumber: 2, plan: { in: many, out: [{ name: '', count: 1 }] } });
    s.observe({ type: 'game-ended', result: 'win' });
    s.observe({ type: 'game-started', onThePlay: false });
    const match = s.current;
    expect(match?.deckId).toBe('00000000-0000-4000-8000-000000000004');
    expect(match?.deckRevisionId).toBeUndefined();
    expect(match?.games[0]?.sideboardPlan).toBeUndefined();
    expect(match?.games[1]?.sideboardPlan?.in).toHaveLength(30);
    expect(match?.games[1]?.sideboardPlan?.in[0]).toEqual({ name: 'Card 0', count: 250 });
    expect(match?.games[1]?.sideboardPlan?.out).toEqual([]);
    s.observe({ type: 'sideboard', gameNumber: 9, plan: { in: [], out: [] } }); // beyond a match
  });
});

describe('OwnLibraryTracker after sideboarding', () => {
  it('gives exact odds in game 2 only for the submitted main deck', () => {
    const lib = new OwnLibraryTracker();
    lib.enterGame(2, 0);
    lib.observe({
      kind: 'own-cards',
      seat: '0',
      librarySize: 2,
      handSize: 1,
      complete: true,
      cards: [{ id: 1, name: 'Island', zone: 'hand' }],
    });
    const deck = new Map([
      ['Island', 2],
      ['Duress', 1],
    ]);
    expect(lib.view(deck)).toEqual({ status: 'unavailable', reason: 'not-game-one' });
    expect(lib.view(deck, { sideboarded: true })).toEqual({
      status: 'exact',
      librarySize: 2,
      pool: [
        ['Duress', 1],
        ['Island', 1],
      ],
    });
    expect(lib.outside()).toEqual(new Map([['Island', 1]]));
  });
});
