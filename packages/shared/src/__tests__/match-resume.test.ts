import { describe, expect, it, vi } from 'vitest';
import {
  type ClientScore,
  continuesSnapshot,
  FIRST_GAME_RESUME_MS,
  finishSnapshot,
  MatchSession,
  type SessionEvent,
  type SessionSnapshot,
} from '../domain/match-session.ts';
import type { PublicGameMessage } from '../endstep/protocol.ts';
import { EndstepMatchTracker, type TrackerDraft } from '../endstep/tracker.ts';
import { MatchDraftSchema, MatchSchema } from '../schemas/match.ts';

/** ADR-0060: a match in progress survives its page (reload, update, closed tab). */

const deps = (id = 1) => {
  let tick = 0;
  return {
    now: () => new Date(Date.UTC(2026, 11, 22, 21, 0, tick++)),
    newId: () => `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`,
  };
};

const tracker = (id = 1) => {
  const events: SessionEvent[] = [];
  const t = new EndstepMatchTracker(deps(id), (e) => events.push(e));
  t.setViewerSeat('0');
  return { t, events };
};

const score = (
  gameNumber: number,
  winsBySeat: number[],
  extra: Partial<Extract<PublicGameMessage, { kind: 'score' }>> = {},
): PublicGameMessage => ({
  kind: 'score',
  gameNumber,
  gamesPerMatch: 3,
  winsBySeat,
  gamesPlayed: winsBySeat.reduce((t, w) => t + w, 0),
  isMatchOver: false,
  active: true,
  turnNumber: 1,
  activeSeat: '0',
  ...extra,
});
const seen = (card: string): PublicGameMessage => ({ kind: 'card-public', seat: '1', card });
const won: PublicGameMessage = { kind: 'game-outcome', winnerSeat: '0' };

/** Tab 1 plays game 1 of a Bo3 (won, Counterspell seen) and is between games when its page goes. */
const afterGameOne = (): TrackerDraft => {
  const { t } = tracker();
  t.handle({ kind: 'own-decklist', mainboard: [{ name: 'Island', count: 60 }] });
  t.handle(score(1, [0, 0], { turnNumber: 0 }));
  t.handle({ kind: 'game-started', firstSeat: '0' });
  t.handle(seen('Counterspell'));
  t.handle(won);
  t.handle(score(2, [1, 0], { active: false, turnNumber: null, activeSeat: null }));
  const draft = t.snapshot();
  if (!draft) throw new Error('expected a match in progress');
  return draft;
};

const completed = (events: SessionEvent[]) => {
  const done = events.find((e) => e.type === 'match-completed');
  if (done?.type !== 'match-completed') throw new Error('expected a completed match');
  expect(MatchSchema.parse(done.match)).toEqual(done.match);
  return done.match;
};

describe('a reloaded page continues the match (EndstepMatchTracker.awaitState / offerDraft)', () => {
  it('keeps game 1 when the page is reloaded between games (regression: saved from game 2 only)', () => {
    const draft = afterGameOne();
    expect(MatchDraftSchema.safeParse({ ...draft, mains: draft.mains }).success).toBe(true);
    const { t, events } = tracker(2);
    t.awaitState(false);
    const decided = vi.fn();
    t.handle(score(2, [1, 0], { turnNumber: 1, activeSeat: '1' })); // the reloaded page's first state
    t.offerDraft({ draft, ageMs: 4_000 }, decided);
    expect(decided).toHaveBeenCalledExactlyOnceWith(true);
    t.handle(seen('Pyroblast'));
    t.handle(won);
    const match = completed(events);
    expect(match.id).toBe(draft.session.match.id); // the same match, not a new one
    expect(match.result).toBe('win');
    expect(match.games.map((g) => [g.number, g.result, g.opponentCardsSeen])).toEqual([
      [1, 'win', ['Counterspell']],
      [2, 'win', ['Pyroblast']],
    ]);
  });

  it('without a draft, the same reload loses game 1, as before (what the draft fixes)', () => {
    const { t, events } = tracker(2);
    t.awaitState(false);
    t.offerDraft(null);
    t.handle(score(2, [1, 0], { turnNumber: 1, activeSeat: '1' }));
    t.handle(seen('Pyroblast'));
    t.handle(won);
    t.handle(score(2, [2, 0], { isMatchOver: true, active: false }));
    expect(completed(events).games.map((g) => g.number)).toEqual([2]);
  });

  it('never continues a draft into another match: the score went back to 0–0', () => {
    const draft = afterGameOne();
    const { t, events } = tracker(2);
    t.awaitState(false);
    const decided = vi.fn();
    t.offerDraft({ draft, ageMs: 60_000 }, decided);
    t.handle(score(1, [0, 0], { turnNumber: 2 }));
    expect(decided).toHaveBeenCalledExactlyOnceWith(false);
    t.handle(seen('Lightning Bolt'));
    t.handle({ kind: 'game-outcome', winnerSeat: '1' });
    t.handle({ kind: 'game-outcome', winnerSeat: '1' });
    t.handle(score(2, [0, 1], { active: false }));
    expect(t.game?.matchId).toBe('00000000-0000-4000-8000-000000000002');
    expect(events).toEqual([]);
  });

  it('plays the messages held before the first state in their order', () => {
    const { t, events } = tracker();
    t.awaitState(false);
    t.handle({ kind: 'game-started', firstSeat: '1' });
    t.handle(seen('Opt'));
    expect(t.game).toBeNull(); // held: which match is it?
    t.handle(score(1, [0, 0], { turnNumber: 1, gamesPerMatch: 1, activeSeat: '1' }));
    t.offerDraft(null);
    expect(t.game).toMatchObject({ gameNumber: 1, onThePlay: false, opponentCards: ['Opt'] });
    t.handle({ kind: 'game-outcome', winnerSeat: '1' });
    t.handle(score(1, [0, 1], { gamesPerMatch: 1, isMatchOver: true, active: false }));
    expect(completed(events).games).toHaveLength(1);
  });

  it('continues a first game only while it is still under way and the draft is recent', () => {
    const { t: first } = tracker();
    first.handle(score(1, [0, 0], { turnNumber: 0 }));
    first.handle({ kind: 'game-started', firstSeat: '0' });
    first.handle(seen('Ponder'));
    const draft = first.snapshot();
    if (!draft) throw new Error('expected a match in progress');

    const fresh = tracker(2);
    fresh.t.awaitState(false);
    const yes = vi.fn();
    fresh.t.offerDraft({ draft, ageMs: 30_000 }, yes);
    fresh.t.handle(score(1, [0, 0], { turnNumber: 4 }));
    expect(yes).toHaveBeenCalledWith(true);
    expect(fresh.t.game?.opponentCards).toEqual(['Ponder']);

    const stale = tracker(3);
    stale.t.awaitState(false);
    const no = vi.fn();
    stale.t.offerDraft({ draft, ageMs: FIRST_GAME_RESUME_MS + 1 }, no);
    stale.t.handle(score(1, [0, 0], { turnNumber: 4 }));
    expect(no).toHaveBeenCalledWith(false);
  });

  it('injected into a page already open: drops what it catches of a game under way until a state', () => {
    const { t, events } = tracker();
    t.awaitState(true);
    t.offerDraft(null);
    t.handle(seen('Brainstorm')); // a fragment of a game already under way: dropped
    t.handle({ kind: 'turn-began', seat: '1', turnNumber: 5 });
    t.handle(score(2, [0, 1], { turnNumber: 6, activeSeat: '0' }));
    t.handle(seen('Daze'));
    expect(t.game).toMatchObject({ gameNumber: 2, opponentCards: ['Daze'] });
    expect(events).toEqual([]);
  });

  it('injected before a game starts: keeps the game from its start event', () => {
    const { t } = tracker();
    t.awaitState(true);
    t.offerDraft(null);
    t.handle({ kind: 'match-format', format: 'pauper' }); // match details are never held
    t.handle({ kind: 'game-started', firstSeat: '0' });
    t.handle(seen('Counterspell'));
    t.handle(score(1, [0, 0], { turnNumber: 1 }));
    expect(t.game).toMatchObject({ onThePlay: true, format: 'pauper', opponentCards: ['Counterspell'] });
  });

  it('gives a draft up when no state can come: spectating, leaving, or too long a wait', () => {
    const draft = afterGameOne();
    const spectator = tracker(2);
    spectator.t.awaitState(false);
    const a = vi.fn();
    spectator.t.offerDraft({ draft, ageMs: 1 }, a);
    spectator.t.handle({ kind: 'spectator', reason: 'flag' });
    expect(a).toHaveBeenCalledExactlyOnceWith(false);

    const leaving = tracker(3);
    leaving.t.awaitState(false);
    const b = vi.fn();
    leaving.t.offerDraft({ draft, ageMs: 1 }, b);
    leaving.t.left();
    expect(b).toHaveBeenCalledExactlyOnceWith(false);

    const flooded = tracker(4);
    flooded.t.awaitState(false);
    const c = vi.fn();
    flooded.t.offerDraft({ draft, ageMs: 1 }, c);
    for (let i = 0; i < 500; i++) flooded.t.handle(seen(`Card ${i}`));
    expect(c).toHaveBeenCalledExactlyOnceWith(false);

    // Not waiting at all: an offer is turned down at once, never kept.
    const late = tracker(5);
    const d = vi.fn();
    late.t.offerDraft({ draft, ageMs: 1 }, d);
    expect(d).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('has no draft between matches, nor while spectating', () => {
    const { t } = tracker();
    expect(t.snapshot()).toBeNull();
    t.handle(score(1, [0, 0], { turnNumber: 0 }));
    t.handle({ kind: 'game-started', firstSeat: '0' });
    expect(t.snapshot()).not.toBeNull();
    t.setSpectator();
    expect(t.snapshot()).toBeNull();
  });
});

describe('MatchSession snapshots (continuesSnapshot, finishSnapshot)', () => {
  const snapshotAfter = (results: Array<'win' | 'loss'>, open = false): SessionSnapshot => {
    const s = new MatchSession(deps());
    for (const result of results) {
      s.observe({ type: 'game-started', onThePlay: true });
      s.observe({ type: 'game-ended', result });
    }
    if (open) s.observe({ type: 'game-started', onThePlay: false });
    const snap = s.snapshot();
    if (!snap) throw new Error('expected a snapshot');
    return snap;
  };
  const client = (over: Partial<ClientScore>): ClientScore => ({
    wins: 0,
    losses: 0,
    gamesPlayed: 0,
    gamesPerMatch: 3,
    active: true,
    turnNumber: 3,
    ...over,
  });

  it('takes the client’s score as proof: every game decided in the snapshot must be in it', () => {
    const snap = snapshotAfter(['win']);
    expect(continuesSnapshot(snap, client({ wins: 1, gamesPlayed: 1 }), 1)).toBe(true);
    expect(continuesSnapshot(snap, client({ wins: 1, losses: 1, gamesPlayed: 2 }), 1)).toBe(true); // played meanwhile
    expect(continuesSnapshot(snap, client({ wins: 0, losses: 1, gamesPlayed: 1 }), 1)).toBe(false);
    expect(continuesSnapshot(snap, client({}), 1)).toBe(false); // a new match
    expect(continuesSnapshot(snap, client({ wins: 1, gamesPlayed: 1, gamesPerMatch: 5 }), 1)).toBe(false);
    expect(continuesSnapshot(snap, client({ wins: 1, gamesPlayed: 0 }), 1)).toBe(false);
  });

  it('resumes exactly where the snapshot was, and a snapshot is a copy', () => {
    const snap = snapshotAfter(['loss'], true);
    const s = new MatchSession(deps(2));
    s.resume(snap);
    expect(s.current).toEqual(snap.match);
    expect(s.gameInProgress).toBe(true);
    const copy = s.snapshot();
    copy?.match.games.pop();
    expect(s.current?.games).toHaveLength(2);
    expect(s.observe({ type: 'game-ended', result: 'loss' })).toMatchObject({
      type: 'match-completed',
      match: { id: snap.match.id, result: 'loss' },
    });
  });

  it('ends a match no page came back to as left: saved with its decided games, else nothing', () => {
    const done = finishSnapshot(snapshotAfter(['win'], true), new Date('2026-12-22T22:00:00.000Z'));
    expect(done).toMatchObject({
      type: 'match-completed',
      match: { result: 'win', endedAt: '2026-12-22T22:00:00.000Z' },
    });
    if (done?.type === 'match-completed') expect(MatchSchema.parse(done.match)).toEqual(done.match);
    expect(finishSnapshot(snapshotAfter([], true), new Date())).toEqual({ type: 'match-discarded' });
    // The same rule as leaving a match on screen (MatchSession on 'left').
    const leaving = new MatchSession(deps(9));
    leaving.resume(snapshotAfter(['win', 'loss'], true));
    const left = leaving.observe({ type: 'left' });
    expect(finishSnapshot(snapshotAfter(['win', 'loss'], true), new Date()).type).toBe(left?.type);
    expect(left).toMatchObject({ match: { result: 'draw' } });
  });
});
