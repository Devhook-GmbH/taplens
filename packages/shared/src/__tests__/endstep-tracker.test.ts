import { describe, expect, it } from 'vitest';
import type { SessionEvent } from '../domain/match-session.ts';
import { BRIDGE_SOURCE, BridgeEnvelopeSchema } from '../endstep/bridge.ts';
import fixture from '../endstep/fixtures/game-stream-bo3.json' with { type: 'json' };
import { projectMatchDetails } from '../endstep/match-details-projection.ts';
import { type NonCardObjects, type PublicGameMessage, projectFrame } from '../endstep/protocol.ts';
import { EndstepMatchTracker } from '../endstep/tracker.ts';
import { MatchSchema } from '../schemas/match.ts';

const stream: PublicGameMessage[] = fixture.frames.flatMap((f) => {
  const p = projectFrame(JSON.stringify(f));
  return p.kind === 'messages' ? [...p.messages] : [];
});

const tracker = () => {
  const events: SessionEvent[] = [];
  let tick = 0;
  const t = new EndstepMatchTracker(
    {
      now: () => new Date(Date.UTC(2026, 11, 13, 21, 0, tick++)),
      newId: () => '00000000-0000-4000-8000-000000000001',
    },
    (e) => events.push(e),
  );
  return { t, events };
};

describe('EndstepMatchTracker on the recorded Bo3 (viewer seat 0, conceded 0–2)', () => {
  it('saves one schema-valid match with both games, play/draw and public opponent cards', () => {
    const { t, events } = tracker();
    t.setViewerSeat(fixture.viewerSeat);
    for (const m of stream) t.handle(m);
    expect(events).toHaveLength(1);
    const [done] = events;
    if (done?.type !== 'match-completed') throw new Error(`expected a completed match, got ${done?.type}`);
    expect(MatchSchema.parse(done.match)).toEqual(done.match);
    expect(done.match.result).toBe('loss');
    expect(done.match.games.map((g) => [g.number, g.onThePlay, g.result])).toEqual([
      [1, false, 'loss'], // attached mid-game: turn 1 was the opponent's ⇒ viewer on the draw
      [2, true, 'loss'], // GAME_STARTED: the viewer chose to play first
    ]);
    const seen = done.match.games.flatMap((g) => g.opponentCardsSeen);
    expect(seen).toEqual(expect.arrayContaining(['Goblin Guide']));
    expect(seen).not.toContain('Hidden card');
  });

  it('buffers messages until the viewer seat is known, then replays them', () => {
    const { t, events } = tracker();
    for (const m of stream) t.handle(m);
    expect(events).toEqual([]);
    t.setViewerSeat('0');
    expect(events.map((e) => e.type)).toEqual(['match-completed']);
  });

  it('exposes the game in progress for the overlay, and only the opponent’s cards', () => {
    const { t } = tracker();
    t.setViewerSeat('0');
    expect(t.game).toBeNull();
    t.handle({
      kind: 'score',
      gameNumber: 1,
      gamesPerMatch: 3,
      winsBySeat: [0, 0],
      isMatchOver: false,
      active: true,
      turnNumber: 0,
      activeSeat: '0',
    });
    t.handle({ kind: 'game-started', firstSeat: '0' });
    t.handle({ kind: 'card-public', seat: '1', card: 'Counterspell' });
    t.handle({ kind: 'card-public', seat: '0', card: 'Island' });
    expect(t.game).toEqual({
      // The match's own id: live sideboarding is keyed by it (ADR-0037).
      matchId: '00000000-0000-4000-8000-000000000001',
      gameNumber: 1,
      onThePlay: true,
      phase: 'playing',
      opponentCards: ['Counterspell'],
      format: 'other',
      ownCards: [],
    });
    t.handle({ kind: 'game-outcome', winnerSeat: '0' });
    // Between games the match stays visible (next game, cards of the whole match so far).
    expect(t.game).toEqual({
      matchId: '00000000-0000-4000-8000-000000000001',
      gameNumber: 2,
      onThePlay: true,
      phase: 'between',
      opponentCards: ['Counterspell'],
      format: 'other',
      ownCards: [],
    });
    t.handle({ kind: 'game-started', firstSeat: '1' });
    t.handle({ kind: 'card-public', seat: '1', card: 'Brainstorm' });
    t.handle({ kind: 'card-public', seat: '1', card: 'Counterspell' });
    expect(t.game).toEqual({
      matchId: '00000000-0000-4000-8000-000000000001',
      gameNumber: 2,
      onThePlay: false,
      phase: 'playing',
      opponentCards: ['Counterspell', 'Brainstorm'],
      format: 'other',
      ownCards: [],
    });
  });

  it('counts the opponent’s revealed cards as seen, marked until they are played', () => {
    const { t, events } = tracker();
    t.setViewerSeat('0');
    t.handle({ kind: 'game-started', firstSeat: '0' });
    t.handle({ kind: 'card-public', seat: '1', card: 'Faerie Seer' });
    // Duress: the opponent's hand, revealed to the viewer.
    t.handle({ kind: 'card-public', seat: '1', card: 'Snuff Out', revealed: true });
    t.handle({ kind: 'card-public', seat: '1', card: 'Counterspell', revealed: true });
    t.handle({ kind: 'card-public', seat: '1', card: 'Faerie Seer', revealed: true }); // already played
    // The viewer's own reveal is never an opponent card, nor a public one.
    t.handle({ kind: 'card-public', seat: '0', card: 'Lightning Bolt', revealed: true });
    expect(t.game?.opponentCards).toEqual(['Faerie Seer', 'Snuff Out', 'Counterspell']);
    expect(t.game?.opponentRevealed).toEqual(['Snuff Out', 'Counterspell']);
    t.handle({ kind: 'card-public', seat: '1', card: 'Counterspell' }); // now cast
    expect(t.game?.opponentRevealed).toEqual(['Snuff Out']);
    t.handle({ kind: 'game-outcome', winnerSeat: '1' });
    t.handle({ kind: 'game-started', firstSeat: '0' });
    t.handle({ kind: 'game-outcome', winnerSeat: '1' });
    const [done] = events;
    if (done?.type !== 'match-completed') throw new Error('expected a completed match');
    expect(done.match.games[0]?.opponentCardsSeen).toEqual(['Faerie Seer', 'Snuff Out', 'Counterspell']);
    // The next match starts with nothing revealed.
    t.handle({ kind: 'game-started', firstSeat: '0' });
    t.handle({ kind: 'card-public', seat: '1', card: 'Snuff Out' });
    expect(t.game?.opponentRevealed).toBeUndefined();
  });

  it('never counts a card twice when its reveal and its play spell it differently', () => {
    const { t, events } = tracker();
    t.setViewerSeat('0');
    t.handle({ kind: 'game-started', firstSeat: '0' });
    t.handle({
      kind: 'card-public',
      seat: '1',
      card: 'Tithing Blade // Consuming Sepulcher',
      revealed: true,
    });
    t.handle({ kind: 'card-public', seat: '1', card: 'Lórien Revealed', revealed: true });
    t.handle({ kind: 'card-public', seat: '1', card: 'Tithing Blade' }); // cast by its front face
    t.handle({ kind: 'card-public', seat: '1', card: 'lórien revealed' });
    t.handle({ kind: 'card-public', seat: '1', card: 'Gurmag Angler' });
    t.handle({ kind: 'card-public', seat: '1', card: 'Gurmag Angler', revealed: true }); // seen again
    expect(t.game?.opponentCards).toEqual([
      'Tithing Blade // Consuming Sepulcher',
      'Lórien Revealed',
      'Gurmag Angler',
    ]);
    expect(t.game?.opponentRevealed).toBeUndefined(); // all played by now
    t.handle({ kind: 'game-outcome', winnerSeat: '1' });
    t.handle({ kind: 'game-started', firstSeat: '1' });
    t.handle({ kind: 'card-public', seat: '1', card: 'Tithing Blade' }); // game 2, other spelling
    expect(t.game?.opponentCards).toHaveLength(3);
    t.handle({ kind: 'game-outcome', winnerSeat: '1' });
    const [done] = events;
    if (done?.type !== 'match-completed') throw new Error('expected a completed match');
    expect(done.match.games[0]?.opponentCardsSeen).toHaveLength(3);
  });

  it('keeps tokens out of the opponent’s cards seen and of the saved match (regression)', () => {
    const { t, events } = tracker();
    t.setViewerSeat('0');
    const memory: NonCardObjects = new Set();
    const feed = (type: string, payload: object) => {
      const p = projectFrame(JSON.stringify({ type, protocolVersion: 1, payload }), memory);
      if (p.kind === 'messages') for (const m of p.messages) t.handle(m);
    };
    const move = (cardId: number, cardName: string, fromZone: string, toZone: string) =>
      feed('GAME_EVENT', {
        type: 'CARD_ZONE_CHANGE',
        cardName,
        cardId,
        fromZone,
        toZone,
        zoneOwnerIndex: '1',
      });
    feed('GAME_STATE', {
      status: 'ACTIVE',
      turnNumber: '0',
      matchScore: { gameNumber: 1, gamesPerMatch: 1, winsBySeat: [0, 0], isMatchOver: false },
    });
    feed('GAME_EVENT', { type: 'GAME_STARTED', playerIndex: '0' });
    feed('GAME_EVENT', { type: 'LAND_PLAYED', cardName: 'Battlefield Forge', cardId: 20, playerIndex: '1' });
    feed('GAME_EVENT', { type: 'SPELL_CAST', cardName: 'Thraben Inspector', cardId: 21, playerIndex: '1' });
    move(21, 'Thraben Inspector', 'Stack', 'Battlefield');
    feed('GAME_EVENT', { type: 'TOKEN_CREATED', cardId: 30, playerIndex: '1' });
    feed('GAME_STATE', {
      status: 'ACTIVE',
      turnNumber: '2',
      players: [
        { id: '0' },
        { id: '1', battlefield: [{ id: 30, name: 'Clue', ownerId: '1', isToken: true }] },
      ],
    });
    move(30, 'Clue', 'Battlefield', 'Graveyard');
    move(31, 'Clue Token', 'Battlefield', 'Graveyard');
    expect(t.game?.opponentCards).toEqual(['Battlefield Forge', 'Thraben Inspector']);
    feed('GAME_EVENT', { type: 'GAME_OUTCOME', playerIndex: '0' });
    const [done] = events;
    if (done?.type !== 'match-completed') throw new Error(`expected a completed match, got ${done?.type}`);
    expect(done.match.games[0]?.opponentCardsSeen).toEqual(['Battlefield Forge', 'Thraben Inspector']);
  });

  it('a Bo1 completes after one game; leaving mid-match saves what was decided', () => {
    const bo1 = tracker();
    bo1.t.setViewerSeat('1');
    bo1.t.handle({
      kind: 'score',
      gameNumber: 1,
      gamesPerMatch: 1,
      winsBySeat: [0, 0],
      isMatchOver: false,
      active: true,
      turnNumber: 0,
      activeSeat: null,
    });
    bo1.t.handle({ kind: 'game-started', firstSeat: '0' });
    bo1.t.handle({ kind: 'game-outcome', winnerSeat: '1' });
    expect(bo1.events).toMatchObject([
      { type: 'match-completed', match: { result: 'win', games: [{ onThePlay: false }] } },
    ]);

    const left = tracker();
    left.t.setViewerSeat('0');
    left.t.handle({ kind: 'game-started', firstSeat: '1' });
    left.t.handle({ kind: 'game-outcome', winnerSeat: null });
    left.t.handle({ kind: 'game-started', firstSeat: '0' });
    left.t.left();
    expect(left.events).toMatchObject([{ type: 'match-completed', match: { result: 'draw' } }]);
  });

  it('does not open a game from a finished or not-yet-started state', () => {
    const { t, events } = tracker();
    t.setViewerSeat('0');
    t.handle({
      kind: 'score',
      gameNumber: 2,
      gamesPerMatch: 3,
      winsBySeat: [0, 2],
      isMatchOver: true,
      active: false,
      turnNumber: 4,
      activeSeat: '0',
    });
    t.handle({
      kind: 'score',
      gameNumber: 1,
      gamesPerMatch: 3,
      winsBySeat: [0, 0],
      isMatchOver: false,
      active: true,
      turnNumber: null,
      activeSeat: '0',
    });
    expect(t.game).toBeNull();
    t.left();
    expect(events).toEqual([]);
  });
});

describe('transformed double-faced cards (same instance id, other face, ADR-0061)', () => {
  const start = (gamesPerMatch = 1) => {
    const { t, events } = tracker();
    t.setViewerSeat('0');
    t.handle({
      kind: 'score',
      gameNumber: 1,
      gamesPerMatch,
      winsBySeat: [0, 0],
      isMatchOver: false,
      active: true,
      turnNumber: 0,
      activeSeat: '0',
    });
    t.handle({ kind: 'game-started', firstSeat: '1' });
    return { t, events };
  };
  const saved = (events: SessionEvent[]) => {
    const done = events.find((e) => e.type === 'match-completed');
    if (done?.type !== 'match-completed') throw new Error('expected a completed match');
    return done.match;
  };

  it('counts the opponent’s card once, under the face it was first seen with', () => {
    // Regression: "Insectile Aberration" became a second card, and a Delver signature was missed.
    const { t, events } = start();
    t.handle({ kind: 'card-public', seat: '1', card: 'Delver of Secrets', id: 41 });
    t.handle({ kind: 'board', seat: '1', cards: ['Insectile Aberration'], ids: [41] });
    t.handle({ kind: 'card-public', seat: '1', card: 'Insectile Aberration', id: 41 });
    expect(t.game?.opponentCards).toEqual(['Delver of Secrets']);
    expect(t.game?.opponentCopies).toBeUndefined(); // one copy
    t.handle({ kind: 'game-outcome', winnerSeat: '1' });
    expect(saved(events).games[0]?.opponentCardsSeen).toEqual(['Delver of Secrets']);
  });

  it('counts the viewer’s own transformed card once too, as drawn', () => {
    const { t, events } = start();
    const own = (name: string, zone: 'hand' | 'battlefield') =>
      t.handle({
        kind: 'own-cards',
        seat: '0',
        librarySize: 52,
        handSize: 7,
        complete: false,
        cards: [{ id: 3, name, zone }],
      });
    own('Delver of Secrets', 'hand');
    own('Insectile Aberration', 'battlefield');
    t.handle({ kind: 'game-outcome', winnerSeat: '0' });
    expect(saved(events).games[0]?.ownCardsSeen).toEqual([{ name: 'Delver of Secrets', count: 1 }]);
  });

  it('reads ids per game: the same id in the next game is another card', () => {
    const { t } = start(3);
    t.handle({ kind: 'card-public', seat: '1', card: 'Delver of Secrets', id: 41 });
    t.handle({ kind: 'game-outcome', winnerSeat: '0' });
    t.handle({ kind: 'game-started', firstSeat: '0' });
    t.handle({ kind: 'card-public', seat: '1', card: 'Lightning Bolt', id: 41 });
    expect(t.game?.opponentEarlier).toEqual([{ name: 'Delver of Secrets', games: [1] }]);
    expect(t.game?.opponentCards).toEqual(['Delver of Secrets', 'Lightning Bolt']);
  });
});

describe('a match that ends without its score (ADR-0061)', () => {
  const project = (frame: unknown): PublicGameMessage[] => {
    const p = projectFrame(JSON.stringify(frame));
    return p.kind === 'messages' ? [...p.messages] : [];
  };
  const bo1 = () => {
    const { t, events } = tracker();
    t.setViewerSeat('0');
    t.handle({ kind: 'game-started', firstSeat: '0' }); // no score: the stream never says Bo1
    t.handle({ kind: 'card-public', seat: '1', card: 'Counterspell' });
    return { t, events };
  };

  it('the server dropping the game (GAME_GONE, no protocol version) ends it; never disables tracking', () => {
    expect(projectFrame(JSON.stringify({ type: 'GAME_GONE', matchId: 'm-1' }))).toEqual({
      kind: 'messages',
      messages: [{ kind: 'match-ended', reason: 'gone' }],
    });
    const { t, events } = bo1();
    t.handle({ kind: 'game-outcome', winnerSeat: '0' });
    for (const m of project({ type: 'GAME_GONE', payload: { matchId: 'm-1' } })) t.handle(m);
    expect(events).toEqual([
      expect.objectContaining({ type: 'match-completed', match: expect.objectContaining({ result: 'win' }) }),
    ]);
    // Gone before any game was decided: nothing worth saving.
    const early = bo1();
    early.t.handle({ kind: 'match-ended', reason: 'gone' });
    expect(early.events).toEqual([{ type: 'match-discarded' }]);
  });

  it('the match’s last state (GAME_OVER) ends it after the score it carries', () => {
    const over = project({
      type: 'GAME_OVER',
      protocolVersion: 1,
      payload: { status: 'COMPLETE', players: [{ id: '0' }, { id: '1' }] },
    });
    expect(over.at(-1)).toEqual({ kind: 'match-ended', reason: 'over' });
    const { t, events } = bo1();
    t.handle({ kind: 'game-outcome', winnerSeat: '1' });
    expect(events).toEqual([]); // regression: a Bo1 without a score waited for a second game
    for (const m of over) t.handle(m);
    expect(events).toEqual([
      expect.objectContaining({
        type: 'match-completed',
        match: expect.objectContaining({ result: 'loss' }),
      }),
    ]);
    // The recorded Bo3 (its GAME_OVER after the deciding score) still saves exactly once.
    const replay = tracker();
    replay.t.setViewerSeat(fixture.viewerSeat);
    for (const m of fixture.frames.flatMap(project)) replay.t.handle(m);
    expect(replay.events.map((e) => e.type)).toEqual(['match-completed']);
  });

  it('a Bo1 ends with its game when the match details say one game', () => {
    expect(projectMatchDetails({ gamesPerMatch: 1 })).toEqual([{ kind: 'match-setup', gamesPerMatch: 1 }]);
    for (const gamesPerMatch of [0, 6, 1.5, '1', null])
      expect(projectMatchDetails({ gamesPerMatch })).toEqual([]);
    const { t, events } = tracker();
    t.setViewerSeat('0');
    t.handle({ kind: 'match-setup', gamesPerMatch: 1 }); // read before the match starts
    t.handle({ kind: 'game-started', firstSeat: '0' });
    t.handle({ kind: 'game-outcome', winnerSeat: '0' });
    expect(events.map((e) => e.type)).toEqual(['match-completed']);
  });

  it('crosses the bridge with its reason and count only', () => {
    const ok = (m: unknown) =>
      BridgeEnvelopeSchema.safeParse({ source: BRIDGE_SOURCE, version: 1, kind: 'messages', messages: [m] })
        .success;
    expect(ok({ kind: 'match-ended', reason: 'gone' })).toBe(true);
    expect(ok({ kind: 'match-ended', reason: 'conceded' })).toBe(false);
    expect(ok({ kind: 'match-setup', gamesPerMatch: 3 })).toBe(true);
    expect(ok({ kind: 'match-setup', gamesPerMatch: 9 })).toBe(false);
    expect(ok({ kind: 'match-setup', gamesPerMatch: 3, matchId: 'x' })).toBe(false);
  });

  it('a watched game is dropped when its match ends', () => {
    const { t } = tracker();
    t.setSpectator();
    t.handle({ kind: 'game-started', firstSeat: '0' });
    t.handle({ kind: 'card-public', seat: '1', card: 'Opt' });
    expect(t.spectated).not.toBeNull();
    t.handle({ kind: 'match-ended', reason: 'over' });
    expect(t.spectated).toEqual({ gameNumber: 1, phase: 'waiting', seats: [] });
  });
});
