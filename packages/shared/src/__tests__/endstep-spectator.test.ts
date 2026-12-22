import { describe, expect, it } from 'vitest';
import { MatchSession, type SessionEvent } from '../domain/match-session.ts';
import { BRIDGE_SOURCE, BridgeEnvelopeSchema } from '../endstep/bridge.ts';
import fixture from '../endstep/fixtures/game-stream-bo3.json' with { type: 'json' };
import oddsFixture from '../endstep/fixtures/game-stream-draw-odds.json' with { type: 'json' };
import { type PublicGameMessage, projectFrame } from '../endstep/protocol.ts';
import { EndstepMatchTracker } from '../endstep/tracker.ts';

type Frame = { type: string; payload?: Record<string, unknown> };
const hidden = { name: 'Hidden card', faceDown: true };

/**
 * The recorded Bo3 as a spectator receives it: every full state carries both hands, each sent only
 * as hidden placeholders (the server hides every hand from someone who holds none of them).
 */
const spectatedFrame = (frame: unknown): unknown => {
  const f = frame as Frame;
  if ((f.type !== 'GAME_STATE' && f.type !== 'GAME_OVER') || !Array.isArray(f.payload?.players)) return f;
  return {
    ...f,
    payload: {
      ...f.payload,
      players: (f.payload.players as Array<{ handSize: number }>).map((p) => ({
        ...p,
        hand: Array.from({ length: p.handSize }, () => hidden),
      })),
    },
  };
};

const project = (frame: unknown): PublicGameMessage[] => {
  const p = projectFrame(JSON.stringify(frame));
  return p.kind === 'messages' ? [...p.messages] : [];
};
const state = (payload: Record<string, unknown>) => ({ type: 'GAME_STATE', protocolVersion: 1, payload });
const players = (...hands: Array<{ handSize: number; hand?: unknown[] }>) =>
  hands.map((h, i) => ({ id: String(i), librarySize: 50, ...h }));
const hiddenHand = (n: number) => ({ handSize: n, hand: Array.from({ length: n }, () => hidden) });

const playerStream = fixture.frames.flatMap(project);
const spectatedStream = fixture.frames.map(spectatedFrame).flatMap(project);

const tracker = () => {
  const events: SessionEvent[] = [];
  const t = new EndstepMatchTracker(
    { now: () => new Date('2026-12-14T21:00:00.000Z'), newId: () => '00000000-0000-4000-8000-000000000001' },
    (e) => events.push(e),
  );
  return { t, events };
};

describe('spectator detection in the projection (before the bridge)', () => {
  it('an explicit flag or spectator role in a full state means spectator', () => {
    for (const flag of [
      { isSpectator: true },
      { spectator: true },
      { spectating: true },
      { isSpectating: true },
      { viewerRole: 'SPECTATOR' },
      { role: ' spectator ' },
      { role: 'observer' },
    ])
      expect(project(state({ ...flag, players: [] })), JSON.stringify(flag)).toEqual([
        { kind: 'spectator', reason: 'flag' },
      ]);
  });

  it('anything short of an explicit true/spectator role is not a flag (fail closed is the inference below)', () => {
    for (const flag of [
      { isSpectator: false },
      { isSpectator: 'true' },
      { spectator: 1 },
      { role: 'player' },
      { viewerRole: 'spectator-ish' },
      { observer: true }, // not an allow-listed key
    ])
      expect(project(state({ ...flag, players: [] })), JSON.stringify(flag)).toEqual([]);
  });

  it('the same flag or role one level down, in a room/table object or the viewer’s entry, means spectator', () => {
    for (const nested of [
      { room: { isSpectator: true } },
      { match: { role: 'Observer' } },
      { game: { spectating: true } },
      { table: { viewerRole: 'spectator' } },
      { viewer: { isSpectating: true } },
      { you: { role: 'spectator' } },
      { self: { spectator: true } },
      { me: { viewerRole: ' SPECTATING ' } },
    ])
      expect(project(state({ ...nested, players: [] })), JSON.stringify(nested)).toEqual([
        { kind: 'spectator', reason: 'flag' },
      ]);
  });

  it('nested shapes need explicit evidence: no deeper levels, no unlisted scopes, no missing seat', () => {
    for (const nested of [
      { room: { isSpectator: false, role: 'player' } },
      { room: { settings: { isSpectator: true } } }, // two levels down
      { lobby: { isSpectator: true } }, // not an allow-listed scope
      { viewer: 'spectator' }, // not an object
      { room: [{ isSpectator: true }] }, // arrays are not scopes
      { viewer: { seat: null } }, // a missing seat alone is no evidence
      { viewerSeat: null, yourSeat: null }, // neither at the top level
      { players: [{ id: '0', role: 'spectator' }] }, // per-player roles are not the viewer's
    ])
      expect(
        project(state(nested)).some((m) => m.kind === 'spectator'),
        JSON.stringify(nested),
      ).toBe(false);
  });

  it('every hand sent only as hidden placeholders ⇒ no seat is the viewer’s ⇒ spectator', () => {
    expect(project(state({ players: players(hiddenHand(7), hiddenHand(6)) }))).toEqual([
      { kind: 'spectator', reason: 'hidden-hands' },
    ]);
  });

  it('gives no evidence when one hand is the viewer’s, empty, missing or partly hidden', () => {
    const own = {
      handSize: 2,
      hand: [
        { id: 1, name: 'Mountain', ownerId: '0' },
        { id: 2, name: 'Lightning Bolt', ownerId: '0' },
      ],
    };
    for (const list of [
      players(own, hiddenHand(7)), // the player's own view
      players({ handSize: 0, hand: [] }, hiddenHand(7)), // hellbent viewer: never a false spectator
      players({ handSize: 7 }, { handSize: 7 }), // trimmed state without hands
      players(hiddenHand(7)), // a single seat listed
      players({ handSize: 7, hand: [hidden] }, hiddenHand(7)), // hand not sent in full length
    ])
      expect(project(state({ players: list })).some((m) => m.kind === 'spectator')).toBe(false);
  });

  it('a spectated state never projects own cards, even if one hand came named (revealed hand)', () => {
    const revealed = {
      handSize: 1,
      hand: [{ id: 9, name: 'Counterspell', ownerId: '1' }],
    };
    const out = project(state({ spectator: true, players: players(hiddenHand(3), revealed) }));
    expect(out.map((m) => m.kind)).toEqual(['spectator']);
  });

  it('the recorded games, as played, never look spectated (no false positives on real captures)', () => {
    const played = [...fixture.frames, ...oddsFixture.frames].flatMap(project);
    expect(played.some((m) => m.kind === 'spectator')).toBe(false);
    expect(spectatedStream.filter((m) => m.kind === 'spectator').length).toBeGreaterThan(0);
  });

  it('the bridge accepts the spectator message and nothing more (strict contract)', () => {
    const envelope = (message: unknown) => ({
      source: BRIDGE_SOURCE,
      version: 1,
      kind: 'messages',
      messages: [message],
    });
    for (const reason of ['flag', 'hidden-hands'])
      expect(BridgeEnvelopeSchema.safeParse(envelope({ kind: 'spectator', reason })).success).toBe(true);
    for (const bad of [
      { kind: 'spectator' },
      { kind: 'spectator', reason: 'guess' },
      { kind: 'spectator', reason: 'flag', viewerName: 'Somebody' },
      { kind: 'spectator', reason: 'flag', seat: '0' },
    ])
      expect(BridgeEnvelopeSchema.safeParse(envelope(bad)).success, JSON.stringify(bad)).toBe(false);
  });
});

describe('MatchSession.abandon', () => {
  it('forgets the match in progress without any event', () => {
    const events: Array<SessionEvent | null> = [];
    const s = new MatchSession({ now: () => new Date(0), newId: () => 'x' });
    events.push(s.observe({ type: 'game-started', onThePlay: true }));
    events.push(s.observe({ type: 'game-ended', result: 'win' }));
    s.abandon();
    expect(s.current).toBeNull();
    expect(s.gameInProgress).toBe(false);
    events.push(s.observe({ type: 'left' }));
    expect(events).toEqual([null, null, null]);
  });
});

describe('EndstepMatchTracker in spectator mode (shown, never recorded)', () => {
  it('a whole spectated Bo3 emits nothing, even with a seat taken from the page', () => {
    const { t, events } = tracker();
    t.setViewerSeat('0'); // what the page's own board says: must not matter
    for (const m of spectatedStream) t.handle(m);
    t.left();
    expect(events).toEqual([]);
    expect(t.game).toBeNull();
  });

  it('spectator mode reported mid-match forgets the match so far: no save on match end or leave', () => {
    const { t, events } = tracker();
    t.setViewerSeat('0');
    const firstOutcome = playerStream.findIndex((m) => m.kind === 'game-outcome');
    for (const m of playerStream.slice(0, firstOutcome + 1)) t.handle(m);
    expect(t.game).not.toBeNull(); // game 1 finished as "player"
    t.setSpectator(); // e.g. the page flipped its spectator flag
    for (const m of playerStream.slice(firstOutcome + 1)) t.handle(m);
    t.left();
    expect(events).toEqual([]);
  });

  it('reported mid-game, the watched view keeps the public cards already on the table', () => {
    const { t, events } = tracker();
    t.setViewerSeat('0');
    t.handle({ kind: 'turn-began', seat: '1', turnNumber: 1 });
    t.handle({ kind: 'card-public', seat: '1', card: 'Mountain' });
    t.handle({ kind: 'card-public', seat: '0', card: 'Island' });
    t.handle({ kind: 'card-public', seat: '1', card: 'Snuff Out', revealed: true }); // not public
    t.handle({ kind: 'spectator', reason: 'hidden-hands' });
    t.handle({ kind: 'card-public', seat: '0', card: 'Duress', revealed: true }); // watched: public only
    expect(t.spectated).toEqual({
      gameNumber: 1,
      phase: 'playing',
      seats: [
        { seat: '0', cards: ['Island'] },
        { seat: '1', cards: ['Mountain'] },
      ],
    });
    expect(events).toEqual([]);
  });

  it('messages buffered before any seat is known are only watched, never recorded', () => {
    const { t, events } = tracker();
    for (const m of playerStream) t.handle(m); // no seat yet: buffered
    t.handle({ kind: 'spectator', reason: 'flag' });
    t.setViewerSeat('0');
    t.left();
    expect(events).toEqual([]);
  });

  it('ignores own cards: no draw odds, no own-deck evidence', () => {
    const { t, events } = tracker();
    t.setViewerSeat('0');
    t.handle({ kind: 'spectator', reason: 'flag' });
    t.handle({ kind: 'game-started', firstSeat: '0' });
    t.handle({
      kind: 'own-cards',
      seat: '0',
      librarySize: 53,
      handSize: 7,
      complete: true,
      cards: [{ id: 1, name: 'Mountain', zone: 'hand' }],
    });
    expect(t.libraryView(new Map([['Mountain', 20]]))).toEqual({ status: 'unavailable', reason: 'waiting' });
    t.handle({ kind: 'game-outcome', winnerSeat: '0' });
    t.left();
    expect(events).toEqual([]);
  });

  it('shows each seat’s public cards for the current game only, dropped when the game ends', () => {
    const { t } = tracker();
    t.handle({ kind: 'spectator', reason: 'hidden-hands' });
    expect(t.isSpectating).toBe(true);
    expect(t.spectated).toEqual({ gameNumber: 1, phase: 'waiting', seats: [] });
    t.handle({ kind: 'game-started', firstSeat: '1' });
    t.handle({ kind: 'card-public', seat: '1', card: 'Opt' });
    t.handle({ kind: 'card-public', seat: '0', card: 'Mountain' });
    t.handle({ kind: 'card-public', seat: '1', card: 'Opt' });
    t.handle({ kind: 'card-public', seat: '1', card: 'Island' });
    expect(t.spectated).toEqual({
      gameNumber: 1,
      phase: 'playing',
      seats: [
        { seat: '0', cards: ['Mountain'] },
        { seat: '1', cards: ['Opt', 'Island'] },
      ],
    });
    t.handle({ kind: 'game-outcome', winnerSeat: '1' });
    expect(t.spectated).toEqual({ gameNumber: 2, phase: 'between', seats: [] });
    t.handle({ kind: 'card-public', seat: '0', card: 'Ponder' }); // between games: not kept
    expect(t.spectated?.seats).toEqual([]);
  });

  it('attaches mid-game from a turn or a score, and forgets everything when the match is over', () => {
    const { t } = tracker();
    t.handle({ kind: 'spectator', reason: 'flag' });
    t.handle({ kind: 'turn-began', seat: '1', turnNumber: 3 });
    expect(t.spectated?.phase).toBe('playing');
    const score = {
      kind: 'score',
      gameNumber: 2,
      gamesPerMatch: 3,
      winsBySeat: [1, 0],
      isMatchOver: false,
      active: true,
      turnNumber: 4,
      activeSeat: '0',
    } as const;
    const { t: other } = tracker();
    other.handle({ kind: 'spectator', reason: 'flag' });
    other.handle(score);
    expect(other.spectated).toMatchObject({ gameNumber: 2, phase: 'playing' });
    other.handle({ kind: 'card-public', seat: '0', card: 'Mountain' });
    other.handle({ ...score, winsBySeat: [2, 0], isMatchOver: true, active: false });
    expect(other.spectated).toEqual({ gameNumber: 2, phase: 'waiting', seats: [] });
  });

  it('bounds what it keeps in memory (cards per seat, seats)', () => {
    const { t } = tracker();
    t.handle({ kind: 'spectator', reason: 'flag' });
    t.handle({ kind: 'game-started', firstSeat: '0' });
    for (let i = 0; i < 300; i++) t.handle({ kind: 'card-public', seat: '0', card: `Card ${i}` });
    for (let s = 0; s < 8; s++) t.handle({ kind: 'card-public', seat: String(s), card: 'X' });
    expect(t.spectated?.seats.find((s) => s.seat === '0')?.cards).toHaveLength(200);
    expect(t.spectated?.seats).toHaveLength(8);
  });

  it('leaving the game screen ends spectator mode: the next match, played, is recorded', () => {
    const { t, events } = tracker();
    t.handle({ kind: 'spectator', reason: 'flag' });
    t.handle({ kind: 'game-started', firstSeat: '0' });
    t.left();
    expect(t.isSpectating).toBe(false);
    expect(t.spectated).toBeNull();
    t.setViewerSeat('0');
    for (const m of playerStream) t.handle(m);
    expect(events.map((e) => e.type)).toEqual(['match-completed']);
  });
});

describe('the stream’s own seat, `viewerSeat` (ADR-0061)', () => {
  const withSeat = (frame: unknown, viewerSeat: unknown): unknown => {
    const f = frame as Frame;
    return f.type === 'GAME_STATE' || f.type === 'GAME_OVER' ? { ...f, viewerSeat } : f;
  };

  it('a seat says the viewer plays it, and overrides the hidden-hands inference', () => {
    const p = { players: players(hiddenHand(7), hiddenHand(7)) };
    expect(project({ ...state(p), viewerSeat: 1 })).toEqual(
      expect.arrayContaining([{ kind: 'viewer', seat: '1' }]),
    );
    expect(project({ ...state(p), viewerSeat: 1 }).some((m) => m.kind === 'spectator')).toBe(false);
    expect(project({ ...state(p), viewerSeat: '0' })[0]).toEqual({ kind: 'viewer', seat: '0' });
    // Without it, the inference applies as before.
    expect(project(state(p))[0]).toEqual({ kind: 'spectator', reason: 'hidden-hands' });
  });

  it('a negative seat says the viewer has none: spectator, no own cards', () => {
    const named = {
      handSize: 2,
      hand: [
        { id: 1, name: 'Opt' },
        { id: 2, name: 'Island' },
      ],
    };
    const out = project({ ...state({ players: players(named, hiddenHand(7)) }), viewerSeat: -1 });
    expect(out[0]).toEqual({ kind: 'spectator', reason: 'seat' });
    expect(out.some((m) => m.kind === 'own-cards' || m.kind === 'viewer')).toBe(false);
  });

  it('anything else says nothing: out of range, fractional, text, null', () => {
    for (const viewerSeat of [8, 1.5, 'x', '-1', null, true, {}])
      expect(
        project({ ...state({ players: players(hiddenHand(1), { handSize: 0 }) }), viewerSeat }),
      ).not.toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'viewer' })]));
  });

  it('crosses the bridge as a seat only', () => {
    const envelope = (m: unknown) => ({ source: BRIDGE_SOURCE, version: 1, kind: 'messages', messages: [m] });
    expect(BridgeEnvelopeSchema.safeParse(envelope({ kind: 'viewer', seat: '1' })).success).toBe(true);
    expect(BridgeEnvelopeSchema.safeParse(envelope({ kind: 'spectator', reason: 'seat' })).success).toBe(
      true,
    );
    expect(BridgeEnvelopeSchema.safeParse(envelope({ kind: 'viewer', seat: '9' })).success).toBe(false);
    expect(BridgeEnvelopeSchema.safeParse(envelope({ kind: 'viewer', seat: '1', name: 'x' })).success).toBe(
      false,
    );
  });

  it('records the played Bo3 from the stream’s seat alone, the page saying nothing', () => {
    const { t, events } = tracker();
    for (const m of fixture.frames.map((f) => withSeat(f, 0)).flatMap(project)) t.handle(m);
    expect(events.map((e) => e.type)).toEqual(['match-completed']);
  });

  it('the stream’s seat wins over the page’s', () => {
    const { t, events } = tracker();
    t.setViewerSeat('1'); // the page shows another seat (its own board view)
    for (const m of fixture.frames.map((f) => withSeat(f, 0)).flatMap(project)) t.handle(m);
    t.setViewerSeat('1');
    const done = events[0];
    expect(done?.type === 'match-completed' && done.match.result).toBe('loss'); // seat 0 lost 0–2
  });

  it('a negative seat in the stream: the Bo3 is watched, never recorded', () => {
    const { t, events } = tracker();
    t.setViewerSeat('0');
    for (const m of fixture.frames.map((f) => withSeat(f, -1)).flatMap(project)) t.handle(m);
    expect(events).toEqual([]);
    expect(t.isSpectating).toBe(true);
  });
});
