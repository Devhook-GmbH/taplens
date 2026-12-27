import { describe, expect, it } from 'vitest';
import { MatchSession, type SessionEvent } from '../domain/match-session.ts';
import { BridgeEnvelopeSchema, PublicGameMessageSchema } from '../endstep/bridge.ts';
import fixture from '../endstep/fixtures/game-stream-bo3.json' with { type: 'json' };
import { type Decklist, OwnLibraryTracker } from '../endstep/own-library.ts';
import {
  BRIDGE_SOURCE,
  BRIDGE_VERSION,
  MAX_BRIDGE_MESSAGES,
  type NonCardObjects,
  type PublicGameMessage,
  projectFrame,
  type ReplayGuard,
  replayGuard,
} from '../endstep/protocol.ts';
import { EndstepMatchTracker } from '../endstep/tracker.ts';
import { cardFaceKeys } from '../metagame/card-key.ts';
import { MatchSchema } from '../schemas/match.ts';

/**
 * Parser hardening cross-checked against an open-source tracker of the same client (ADR-0031):
 * (a) Bo3 result from the running score when an outcome event is missed, (b) reconnect replays,
 * (c) a page joined mid-game, (d) own cards matched by normalized names / faces, (e) Commander's
 * command zone in draw odds.
 */

type Frame = { readonly type: string; readonly protocolVersion?: number; readonly payload: unknown };

const projected = (
  frames: readonly unknown[],
  memory: NonCardObjects = new Set(),
  guard: ReplayGuard = replayGuard(),
): PublicGameMessage[] =>
  frames.flatMap((f) => {
    const p = projectFrame(JSON.stringify(f), memory, guard);
    return p.kind === 'messages' ? [...p.messages] : [];
  });

const tracker = (viewer = '0') => {
  const events: SessionEvent[] = [];
  let tick = 0;
  const t = new EndstepMatchTracker(
    {
      now: () => new Date(Date.UTC(2026, 11, 16, 10, 0, tick++)),
      newId: () => '00000000-0000-4000-8000-000000000031',
    },
    (e) => events.push(e),
  );
  t.setViewerSeat(viewer);
  return {
    t,
    events,
    feed: (ms: readonly PublicGameMessage[]) => {
      for (const m of ms) t.handle(m);
    },
  };
};

const completed = (events: readonly SessionEvent[]) =>
  events.flatMap((e) => (e.type === 'match-completed' ? [e.match] : []));

const score = (
  gameNumber: number,
  winsBySeat: number[],
  extra: Partial<Extract<PublicGameMessage, { kind: 'score' }>> = {},
): PublicGameMessage => ({
  kind: 'score',
  gameNumber,
  gamesPerMatch: 3,
  winsBySeat,
  isMatchOver: false,
  active: true,
  turnNumber: 0,
  activeSeat: null,
  ...extra,
});

const event = (payload: object, seq?: number): Frame => ({
  type: 'GAME_EVENT',
  protocolVersion: 1,
  payload: seq === undefined ? payload : { ...payload, sequenceNumber: seq },
});
const state = (gameNumber: number, winsBySeat: number[], extra: object = {}): Frame => ({
  type: 'GAME_STATE',
  protocolVersion: 1,
  payload: {
    status: 'ACTIVE',
    turnNumber: '3',
    activePlayerId: '1',
    matchScore: { gameNumber, gamesPerMatch: 3, winsBySeat, isMatchOver: false },
    players: [],
    ...extra,
  },
});

describe('(a) Bo3 result from the running score when an outcome event is missed', () => {
  it('saves the recorded Bo3 right even with every GAME_OUTCOME dropped', () => {
    const frames = fixture.frames.filter(
      (f) => !(f.type === 'GAME_EVENT' && (f.payload as { type?: string }).type === 'GAME_OUTCOME'),
    );
    expect(frames.length).toBe(fixture.frames.length - 2);
    const { feed, events } = tracker(String(fixture.viewerSeat));
    feed(projected(frames));
    const [match, ...more] = completed(events);
    expect(more).toEqual([]);
    expect(MatchSchema.safeParse(match).success).toBe(true);
    expect(match).toMatchObject({ result: 'loss', games: [{ result: 'loss' }, { result: 'loss' }] });
  });

  it('settles the open game from the next score, then plays on normally', () => {
    const { t, events } = tracker('0');
    t.handle(score(1, [0, 0]));
    t.handle({ kind: 'game-started', firstSeat: '0' });
    // GAME_OUTCOME (seat 0 won) never arrives: the next game's first state says 1–0.
    t.handle(score(2, [1, 0]));
    expect(t.game).toMatchObject({ gameNumber: 2, phase: 'between' });
    t.handle({ kind: 'game-started', firstSeat: '1' });
    t.handle({ kind: 'game-outcome', winnerSeat: '0' });
    expect(completed(events)).toMatchObject([
      {
        result: 'win',
        games: [
          { number: 1, result: 'win' },
          { number: 2, result: 'win' },
        ],
      },
    ]);
  });

  it('gives the missed result to the older game when the next one started first', () => {
    const { t, events } = tracker('0');
    t.handle(score(1, [0, 0]));
    t.handle({ kind: 'game-started', firstSeat: '0' });
    // Outcome of game 1 missed; game 2 starts before any score says who won game 1.
    t.handle({ kind: 'game-started', firstSeat: '0' });
    t.handle(score(2, [0, 1], { turnNumber: 1, activeSeat: '0' }));
    expect(t.game).toMatchObject({ gameNumber: 2, phase: 'playing' });
    t.handle({ kind: 'game-outcome', winnerSeat: '1' });
    expect(completed(events)).toMatchObject([
      {
        result: 'loss',
        games: [
          { number: 1, result: 'loss' },
          { number: 2, result: 'loss' },
        ],
      },
    ]);
  });

  it('never counts a result twice: an outcome then its score settle one game', () => {
    const { t, events } = tracker('0');
    t.handle(score(1, [0, 0]));
    t.handle({ kind: 'game-started', firstSeat: '0' });
    t.handle({ kind: 'game-outcome', winnerSeat: '1' });
    t.handle(score(2, [0, 1]));
    t.handle({ kind: 'game-started', firstSeat: '1' });
    t.handle(score(2, [0, 1], { turnNumber: 2, activeSeat: '0' }));
    expect(t.game).toMatchObject({ gameNumber: 2, phase: 'playing' });
    t.left();
    expect(completed(events)).toMatchObject([{ result: 'loss', games: [{ result: 'loss' }, {}] }]);
    expect(completed(events)[0]?.games[1]?.result).toBeUndefined();
  });

  it('a match the client says is over ends with its score, games before attaching included', () => {
    const { t, events } = tracker('1');
    // Attached in game 3 at 1–1: only game 3 is seen (under the client's number), its outcome is missed.
    t.handle(score(3, [1, 1], { turnNumber: 5, activeSeat: '1' }));
    t.handle(score(3, [1, 2], { isMatchOver: true, active: false }));
    expect(completed(events)).toMatchObject([{ result: 'win', games: [{ number: 3, result: 'win' }] }]);
  });

  it('makes no guess when both sides gained at once, or the score went down', () => {
    const session = new MatchSession({ now: () => new Date(0), newId: () => 'm' });
    session.observe({ type: 'score', wins: 0, losses: 0, over: false });
    session.observe({ type: 'game-started', onThePlay: true });
    session.observe({ type: 'game-started', onThePlay: true });
    expect(session.observe({ type: 'score', wins: 1, losses: 1, over: false })).toBeNull();
    expect(session.current?.games.map((g) => g.result)).toEqual([undefined, undefined]);
    expect(session.gameInProgress).toBe(true);
    // A lower score (another match's) is a new reference, never a result.
    expect(session.observe({ type: 'score', wins: 0, losses: 0, over: false })).toBeNull();
    expect(session.observe({ type: 'score', wins: 0, losses: 1, over: false })).toBeNull();
    expect(session.current?.games.map((g) => g.result)).toEqual(['loss', undefined]);
  });

  it('ignores the first score of a match (no reference yet) and scores between matches', () => {
    const session = new MatchSession({ now: () => new Date(0), newId: () => 'm' });
    session.observe({ type: 'game-started', onThePlay: true });
    expect(session.observe({ type: 'score', wins: 1, losses: 0, over: false })).toBeNull();
    expect(session.current?.games[0]?.result).toBeUndefined();
    session.observe({ type: 'game-ended', result: 'win' });
    session.observe({ type: 'game-started', onThePlay: false });
    // 1–0 was already the reference; the observed win moves it to 2–0, then the score agrees.
    const done = session.observe({ type: 'score', wins: 2, losses: 0, over: true });
    expect(done).toMatchObject({ type: 'match-completed', match: { result: 'win' } });
    expect(session.observe({ type: 'score', wins: 2, losses: 0, over: true })).toBeNull();
  });
});

describe('(b) reconnect: replayed events are processed once, never dropped or doubled', () => {
  const attach = (frames: readonly unknown[], protocolVersion?: number) => ({
    type: 'ATTACH',
    ...(protocolVersion === undefined ? {} : { protocolVersion }),
    payload: { frames },
  });

  it('projects each frame of a replay bundle, inheriting its protocol version', () => {
    const inner = [
      { type: 'GAME_EVENT', payload: { type: 'SPELL_CAST', playerIndex: '1', cardName: 'Counterspell' } },
      event({ type: 'GAME_OUTCOME', playerIndex: '1' }),
    ];
    expect(projected([attach(inner)])).toEqual([
      { kind: 'card-public', seat: '1', card: 'Counterspell' },
      { kind: 'game-outcome', winnerSeat: '1' },
    ]);
    expect(projected([attach(inner, 1)])).toHaveLength(2);
    expect(projectFrame(JSON.stringify(attach(inner, 2)))).toEqual({ kind: 'unsupported-protocol' });
    expect(projectFrame(JSON.stringify(attach([{ ...inner[1], protocolVersion: 3 }])))).toEqual({
      kind: 'unsupported-protocol',
    });
  });

  it('ignores nested bundles, malformed bundles and anything not a frame', () => {
    expect(projectFrame(JSON.stringify(attach([attach([event({ type: 'GAME_OUTCOME' })])])))).toEqual({
      kind: 'ignored',
    });
    for (const bad of [
      { type: 'ATTACH' },
      { type: 'ATTACH', payload: { frames: 'x' } },
      attach([1, null, 'x']),
    ])
      expect(projectFrame(JSON.stringify(bad))).toEqual({ kind: 'ignored' });
  });

  it('drops events already seen on the match stream, by sequence number', () => {
    const guard = replayGuard();
    const live = [
      state(1, [0, 0]),
      event({ type: 'SPELL_CAST', playerIndex: '1', cardName: 'Ponder' }, 10),
      event({ type: 'SPELL_CAST', playerIndex: '1', cardName: 'Brainstorm' }, 11),
    ];
    expect(projected(live, new Set(), guard).filter((m) => m.kind === 'card-public')).toHaveLength(2);
    // The socket dropped; the new one replays from the last full state, plus what was missed.
    const replay = attach([
      state(1, [0, 0]),
      event({ type: 'SPELL_CAST', playerIndex: '1', cardName: 'Ponder' }, 10),
      event({ type: 'SPELL_CAST', playerIndex: '1', cardName: 'Brainstorm' }, 11),
      event({ type: 'SPELL_CAST', playerIndex: '1', cardName: 'Preordain' }, 12),
      event({ type: 'GAME_OUTCOME', playerIndex: '1' }, 13),
    ]);
    expect(projected([replay], new Set(), guard).filter((m) => m.kind !== 'score')).toEqual([
      { kind: 'card-public', seat: '1', card: 'Preordain' },
      { kind: 'game-outcome', winnerSeat: '1' },
    ]);
  });

  it('starts the numbering over with each game, and with each match', () => {
    const guard = replayGuard();
    projected(
      [state(1, [0, 0]), event({ type: 'TURN_BEGAN', playerIndex: '0', turnNumber: 1 }, 40)],
      new Set(),
      guard,
    );
    projected([event({ type: 'GAME_OUTCOME', playerIndex: '0' }, 41)], new Set(), guard);
    // Game 2's events restart at 1, before or after its first full state.
    expect(projected([event({ type: 'GAME_STARTED', playerIndex: '1' }, 1)], new Set(), guard)).toEqual([
      { kind: 'game-started', firstSeat: '1' },
    ]);
    expect(projected([event({ type: 'GAME_STARTED', playerIndex: '1' }, 1)], new Set(), guard)).toEqual([]);
    projected(
      [state(2, [1, 0]), event({ type: 'TURN_BEGAN', playerIndex: '1', turnNumber: 1 }, 30)],
      new Set(),
      guard,
    );
    expect(guard).toMatchObject({ game: 2, wins: 1, seq: 30 });
    // A new match on the same stream (fewer wins) starts over too.
    projected([state(2, [0, 0])], new Set(), guard);
    expect(guard).toMatchObject({ game: 2, wins: 0, seq: 0 });
  });

  it('never drops reveals (hash-like numbers) nor events without a number', () => {
    const guard = replayGuard();
    projected([event({ type: 'TURN_BEGAN', playerIndex: '0', turnNumber: 2 }, 500)], new Set(), guard);
    const reveal = event({ type: 'CARD_REVEALED', playerIndex: '1', cardName: 'Force of Will' }, 7e15);
    const plain = event({ type: 'SPELL_CAST', playerIndex: '1', cardName: 'Daze' });
    expect(
      projected([reveal, reveal, plain, plain], new Set(), guard).filter((m) => m.kind === 'card-public'),
    ).toHaveLength(4);
    expect(guard.seq).toBe(500);
  });

  it('an ended game replayed after a reconnect neither reopens nor counts twice', () => {
    const guard = replayGuard();
    const { feed, events, t } = tracker('0');
    const game1 = [
      state(1, [0, 0], { turnNumber: '0', activePlayerId: null }),
      event({ type: 'GAME_STARTED', playerIndex: '0' }, 1),
      event({ type: 'TURN_BEGAN', playerIndex: '0', turnNumber: 1 }, 2),
      state(1, [0, 0], { turnNumber: '1', activePlayerId: '0' }),
      event({ type: 'GAME_OUTCOME', playerIndex: '0' }, 3),
    ];
    feed(projected(game1, new Set(), guard));
    expect(t.game).toMatchObject({ gameNumber: 2, phase: 'between' });
    // The reconnect replays game 1's last state (turn 1, active) and its outcome.
    feed(projected([attach(game1.slice(3))], new Set(), guard));
    // Even without sequence numbers (a fresh guard), the ended game is never reopened.
    feed(projected([attach([state(1, [0, 0], { turnNumber: '1', activePlayerId: '0' })])]));
    expect(t.game).toMatchObject({ gameNumber: 2, phase: 'between' });
    t.left();
    expect(completed(events)).toMatchObject([{ result: 'win', games: [{ result: 'win' }] }]);
    expect(completed(events)[0]?.games).toHaveLength(1);
  });

  it('keeps a long replay bridge-valid when posted in envelopes of at most 20 messages', () => {
    const cards = Array.from({ length: 45 }, (_, i) =>
      event({ type: 'SPELL_CAST', playerIndex: '1', cardName: `Card ${i}` }, i + 1),
    );
    const out = projected([attach(cards)]);
    expect(out).toHaveLength(45);
    for (let i = 0; i < out.length; i += MAX_BRIDGE_MESSAGES) {
      const envelope = {
        source: BRIDGE_SOURCE,
        version: BRIDGE_VERSION,
        kind: 'messages',
        messages: out.slice(i, i + MAX_BRIDGE_MESSAGES),
      };
      expect(BridgeEnvelopeSchema.safeParse(envelope).success).toBe(true);
    }
  });
});

describe('(c) a page joined mid-game reads the opponent’s public zones', () => {
  const card = (id: number, name: string, ownerId: string, extra: object = {}) => ({
    id,
    name,
    ownerId,
    ...extra,
  });
  const midGame = state(1, [0, 0], {
    turnNumber: '6',
    activePlayerId: '1',
    players: [
      { id: '0', librarySize: 40, handSize: 0, hand: [], battlefield: [card(1, 'Island', '0')] },
      {
        id: '1',
        librarySize: 80,
        handSize: 1,
        hand: [{ name: 'Hidden card', faceDown: true }],
        battlefield: [
          card(20, 'Sol Ring', '1'),
          card(21, 'Treasure Token', '1', { isToken: true }),
          card(22, 'Hidden card', '1', { faceDown: true }),
          card(23, 'Clone of Sol Ring', '1', { isCopyOfRealCard: true }),
        ],
        graveyard: [card(24, 'Swords to Plowshares', '1')],
        exile: [card(25, 'Morph', '1', { faceDown: true })],
        commandZone: [
          card(26, 'Atraxa, Grand Unifier', '1', { isCommander: true }),
          card(27, 'Commander Effect', '1'),
        ],
      },
    ],
    stack: [
      { isAbility: true, sourceCard: card(20, 'Sol Ring', '1') },
      { sourceCard: card(28, 'Counterspell', '1') },
      card(29, 'Arcane Signet', '1'),
    ],
  });

  it('projects one board per owner: public, face-up cards of decks only', () => {
    const boards = projected([midGame]).filter((m) => m.kind === 'board');
    expect(boards).toEqual([
      { kind: 'board', seat: '0', cards: ['Island'], ids: [1] },
      {
        kind: 'board',
        seat: '1',
        cards: ['Sol Ring', 'Swords to Plowshares', 'Atraxa, Grand Unifier', 'Counterspell', 'Arcane Signet'],
        ids: [20, 24, 26, 28, 29], // Sol Ring once: its ability on the stack is not another copy
        commanders: ['Atraxa, Grand Unifier'], // flagged in the command zone (ADR-0046)
      },
    ]);
    for (const b of boards) expect(PublicGameMessageSchema.safeParse(b).success).toBe(true);
    expect(JSON.stringify(boards)).not.toMatch(/Hidden|Token|Clone|Morph|Commander Effect/);
  });

  it('attributes a card to its owner, not to the battlefield it sits on', () => {
    const stolen = state(1, [0, 0], {
      players: [
        { id: '0', battlefield: [card(5, 'Thoughtseize', '1')] },
        { id: '1', battlefield: [] },
      ],
    });
    expect(projected([stolen]).filter((m) => m.kind === 'board')).toEqual([
      { kind: 'board', seat: '1', cards: ['Thoughtseize'], ids: [5] },
    ]);
  });

  it('shows and saves the opponent’s cards (commander included) after attaching mid-game', () => {
    const { feed, t, events } = tracker('0');
    feed(projected([midGame]));
    expect(t.game?.opponentCards).toEqual([
      'Sol Ring',
      'Swords to Plowshares',
      'Atraxa, Grand Unifier',
      'Counterspell',
      'Arcane Signet',
    ]);
    // Seen again in later states: still one entry each.
    feed(projected([midGame]));
    t.handle({ kind: 'game-outcome', winnerSeat: '1' });
    t.left();
    expect(completed(events)[0]?.games[0]?.opponentCardsSeen).toHaveLength(5);
  });

  it('a board between games or of the viewer’s own seat records nothing', () => {
    const { t } = tracker('0');
    t.handle({ kind: 'board', seat: '1', cards: ['Sol Ring'] });
    expect(t.game).toBeNull();
    t.handle({ kind: 'game-started', firstSeat: '0' });
    t.handle({ kind: 'board', seat: '0', cards: ['Island'] });
    expect(t.game?.opponentCards).toEqual([]);
  });

  it('keeps the opponent’s commanders for the match, never the viewer’s (ADR-0046)', () => {
    const { t, feed } = tracker('0');
    t.handle({ kind: 'game-started', firstSeat: '0' });
    t.handle({
      kind: 'board',
      seat: '0',
      cards: ['Omnath, Locus of Mana'],
      commanders: ['Omnath, Locus of Mana'],
    });
    expect(t.game?.opponentCommanders).toBeUndefined();
    feed(projected([midGame]));
    expect(t.game?.opponentCommanders).toEqual(['Atraxa, Grand Unifier']);
    // A later state without the flag (the commander moved on) does not forget it.
    t.handle({ kind: 'board', seat: '1', cards: ['Sol Ring'] });
    expect(t.game?.opponentCommanders).toEqual(['Atraxa, Grand Unifier']);
    t.handle({ kind: 'game-outcome', winnerSeat: '1' });
    t.left();
    t.handle({ kind: 'game-started', firstSeat: '0' });
    expect(t.game?.opponentCommanders).toBeUndefined(); // the next match brings its own
  });

  it('rejects a board naming too many commanders', () => {
    const board = { kind: 'board', seat: '1', cards: ['A'] };
    expect(PublicGameMessageSchema.safeParse({ ...board, commanders: ['A', 'B'] }).success).toBe(true);
    expect(
      PublicGameMessageSchema.safeParse({ ...board, commanders: ['A', 'B', 'C', 'D', 'E'] }).success,
    ).toBe(false);
  });

  it('a spectator sees the boards of the game being watched', () => {
    const { t } = tracker('0');
    t.setSpectator();
    t.handle({ kind: 'game-started', firstSeat: '0' });
    t.handle({ kind: 'board', seat: '1', cards: ['Sol Ring', 'Sol Ring', 'Mox Opal'] });
    expect(t.spectated?.seats).toEqual([{ seat: '1', cards: ['Sol Ring', 'Mox Opal'] }]);
  });

  it('rejects boards the bridge must never carry', () => {
    for (const bad of [
      { kind: 'board', seat: '9', cards: ['Sol Ring'] },
      { kind: 'board', seat: '1', cards: [] },
      { kind: 'board', seat: '1', cards: ['x'.repeat(201)] },
      { kind: 'board', seat: '1', cards: ['Sol Ring'], owner: 'Bob' },
    ])
      expect(PublicGameMessageSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
});

type Zone = 'hand' | 'battlefield' | 'graveyard' | 'exile' | 'stack' | 'command';
const own = (cards: ReadonlyArray<readonly [number, string, Zone]>, librarySize: number) =>
  ({
    kind: 'own-cards',
    seat: '0',
    librarySize,
    handSize: cards.filter(([, , z]) => z === 'hand').length,
    complete: true,
    cards: cards.map(([id, name, zone]) => ({ id, name, zone })),
  }) as const;

const library = (snapshots: ReadonlyArray<ReturnType<typeof own>>, deck: Decklist) => {
  const t = new OwnLibraryTracker();
  t.enterGame(1, 0);
  for (const s of snapshots) t.observe(s);
  return t.view(deck);
};

describe('(d) own cards matched by normalized names, so odds never report a false mismatch', () => {
  it('folds case, quotes, accents, dashes and split-card spellings into shared keys', () => {
    expect(cardFaceKeys('Fire // Ice')).toEqual(['fire', 'ice']);
    expect(cardFaceKeys('Fire/Ice')).toEqual(['fire/ice', 'fire', 'ice']);
    expect(cardFaceKeys('LIM-DÛL’S VAULT')).toEqual(["lim-dul's vault"]);
    expect(cardFaceKeys('Lim–Dûl’s Vault')).toEqual(["lim-dul's vault"]);
    expect(cardFaceKeys('  ')).toEqual([]);
    expect(cardFaceKeys('Fire /  / Ice')).toEqual(['fire / / ice', 'fire', 'ice']);
  });

  it('splits faces in linear time on hostile whitespace (CodeQL js/polynomial-redos)', () => {
    const start = performance.now();
    expect(cardFaceKeys(`a${' '.repeat(50_000)}b`)).toEqual(['a b']);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it.each([
    ['split card listed whole, shown whole', 'Fire // Ice', 'Fire // Ice'],
    ['split card listed whole, shown by one half', 'Fire // Ice', 'Fire'],
    ['split card listed with one slash', 'Fire/Ice', 'Fire // Ice'],
    ['card listed by its front face only', 'Delver of Secrets', 'Delver of Secrets // Insectile Aberration'],
    ['other casing and punctuation', 'Lim-Dûl’s Vault', "lim-dul's vault"],
  ])('%s', (_, listed, shown) => {
    const deck: Decklist = new Map([
      ['Island', 8],
      [listed, 2],
    ]);
    const view = library(
      [
        own(
          [
            [1, shown, 'hand'],
            [2, 'Island', 'hand'],
          ],
          8,
        ),
      ],
      deck,
    );
    expect(view).toEqual({
      status: 'exact',
      librarySize: 8,
      pool: [
        ['Island', 7],
        [listed, 1],
      ].sort(([a], [b]) => String(a).localeCompare(String(b))),
    });
  });

  it('a transformed card keeps the name it was first seen under (back face on the battlefield)', () => {
    const deck: Decklist = new Map([
      ['Delver of Secrets', 4],
      ['Island', 6],
    ]);
    const view = library(
      [
        own(
          [
            [1, 'Delver of Secrets', 'hand'],
            [2, 'Island', 'hand'],
          ],
          8,
        ),
        own(
          [
            [1, 'Insectile Aberration', 'battlefield'],
            [2, 'Island', 'battlefield'],
          ],
          8,
        ),
      ],
      deck,
    );
    expect(view).toMatchObject({
      status: 'exact',
      pool: [
        ['Delver of Secrets', 3],
        ['Island', 5],
      ],
    });
  });

  it('a back face listed with both faces is found even when first seen transformed', () => {
    const deck: Decklist = new Map([['Delver of Secrets // Insectile Aberration', 4]]);
    const view = library([own([[1, 'Insectile Aberration', 'battlefield']], 3)], deck);
    expect(view).toMatchObject({ status: 'exact', pool: [['Delver of Secrets // Insectile Aberration', 3]] });
  });

  it('an entry never loses its own name to another entry’s face', () => {
    const deck: Decklist = new Map([
      ['Ice', 1],
      ['Fire // Ice', 1],
    ]);
    const view = library([own([[1, 'Ice', 'hand']], 1)], deck);
    expect(view).toMatchObject({ status: 'exact', pool: [['Fire // Ice', 1]] });
  });

  it('still reports a real mismatch: a card the list does not hold, or one copy too many', () => {
    const deck: Decklist = new Map([['Island', 3]]);
    expect(library([own([[1, 'Swamp', 'hand']], 2)], deck)).toEqual({
      status: 'unavailable',
      reason: 'deck-mismatch',
    });
    const two: Decklist = new Map([
      ['Fire // Ice', 1],
      ['Island', 1],
    ]);
    expect(
      library(
        [
          own(
            [
              [1, 'Fire', 'hand'],
              [2, 'Ice', 'hand'],
            ],
            0,
          ),
        ],
        two,
      ),
    ).toEqual({
      status: 'unavailable',
      reason: 'deck-mismatch',
    });
  });
});

describe('(e) Commander: the command zone counts in deck size and draw odds', () => {
  /** A 100-card toy singleton deck: 1 commander, 39 Forest, 60 others (here: 60 Island). */
  const withCommander: Decklist = new Map([
    ['Omnath, Locus of Mana', 1],
    ['Forest', 39],
    ['Island', 60],
  ]);
  const without: Decklist = new Map([
    ['Forest', 39],
    ['Island', 60],
  ]);
  const opening = own(
    [
      [100, 'Omnath, Locus of Mana', 'command'],
      [1, 'Forest', 'hand'],
      [2, 'Island', 'hand'],
      [3, 'Island', 'hand'],
      [4, 'Forest', 'hand'],
      [5, 'Island', 'hand'],
      [6, 'Island', 'hand'],
      [7, 'Island', 'hand'],
    ],
    92,
  );

  it('exact odds when the list holds its commander (100 cards)', () => {
    expect(library([opening], withCommander)).toEqual({
      status: 'exact',
      librarySize: 92,
      pool: [
        ['Forest', 37],
        ['Island', 55],
      ],
    });
  });

  it('exact odds when the list leaves the commander out (99 cards)', () => {
    expect(library([opening], without)).toEqual({
      status: 'exact',
      librarySize: 92,
      pool: [
        ['Forest', 37],
        ['Island', 55],
      ],
    });
  });

  it('the commander cast from the command zone is still not in the library', () => {
    const cast = own(
      [
        [100, 'Omnath, Locus of Mana', 'battlefield'],
        ...opening.cards.slice(1).map((c) => [c.id, c.name, c.zone] as const),
      ],
      92,
    );
    for (const deck of [withCommander, without])
      expect(library([opening, cast], deck)).toMatchObject({ status: 'exact', librarySize: 92 });
  });

  it('a deck one card short of its commander list is still a mismatch', () => {
    const short: Decklist = new Map([
      ['Forest', 38],
      ['Island', 60],
    ]);
    expect(library([opening], short)).toEqual({ status: 'unavailable', reason: 'deck-mismatch' });
  });

  it('projects own commanders (flagged) from the command zone, never its effect objects', () => {
    const [ownCards] = projected([
      {
        type: 'GAME_STATE',
        protocolVersion: 1,
        payload: {
          players: [
            {
              id: '0',
              librarySize: 92,
              handSize: 1,
              hand: [{ id: 1, name: 'Forest', ownerId: '0' }],
              commandZone: [
                { id: 100, name: 'Omnath, Locus of Mana', ownerId: '0', isCommander: true },
                { id: 101, name: 'Commander Effect', ownerId: '0' },
                { id: 102, name: 'Monarch', ownerId: '0', types: ['Emblem'], isCommander: true },
              ],
            },
          ],
        },
      },
    ]);
    expect(ownCards).toEqual({
      kind: 'own-cards',
      seat: '0',
      librarySize: 92,
      handSize: 1,
      complete: true,
      cards: [
        { id: 1, name: 'Forest', zone: 'hand' },
        { id: 100, name: 'Omnath, Locus of Mana', zone: 'command' },
      ],
    });
    expect(PublicGameMessageSchema.safeParse(ownCards).success).toBe(true);
  });

  it('counts a spell on the stack by its card, never an ability of a permanent', () => {
    const [ownCards] = projected([
      {
        type: 'GAME_STATE',
        protocolVersion: 1,
        payload: {
          players: [
            {
              id: '0',
              librarySize: 5,
              handSize: 0,
              hand: [],
              battlefield: [{ id: 3, name: 'Sol Ring', ownerId: '0' }],
            },
          ],
          stack: [
            { isAbility: true, sourceCard: { id: 3, name: 'Sol Ring', ownerId: '0' } },
            { sourceCard: { id: 4, name: 'Cultivate', ownerId: '0' } },
          ],
        },
      },
    ]);
    expect(ownCards).toMatchObject({
      cards: [
        { id: 3, name: 'Sol Ring', zone: 'battlefield' },
        { id: 4, name: 'Cultivate', zone: 'stack' },
      ],
    });
  });

  it('the tracker’s deck-size format counts the command zone: a 100-card game is Commander', () => {
    const { t } = tracker('0');
    t.handle({ kind: 'game-started', firstSeat: '0' });
    t.handle(opening);
    expect(t.game?.format).toBe('commander');
    expect(t.libraryView(withCommander)).toMatchObject({ status: 'exact', librarySize: 92 });
  });
});
