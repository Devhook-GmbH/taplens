import { describe, expect, it } from 'vitest';
import { MatchSession, type SessionEvent } from '../domain/match-session.ts';
import { PublicGameMessageSchema } from '../endstep/bridge.ts';
import fixture from '../endstep/fixtures/game-stream-draw-odds.json' with { type: 'json' };
import { OpeningHandCapture } from '../endstep/opening-hand.ts';
import { type OwnCard, type PublicGameMessage, projectFrame } from '../endstep/protocol.ts';
import { EndstepMatchTracker } from '../endstep/tracker.ts';
import { MatchSchema } from '../schemas/match.ts';

const project = (frame: unknown): PublicGameMessage[] => {
  const p = projectFrame(JSON.stringify(frame));
  return p.kind === 'messages' ? [...p.messages] : [];
};
const event = (payload: Record<string, unknown>) => ({ type: 'GAME_EVENT', protocolVersion: 1, payload });
const card = (id: number, name: string, zone: OwnCard['zone'] = 'hand'): OwnCard => ({ id, name, zone });
const hand = (...names: string[]) => names.map((name, i) => card(i + 1, name));
const SEVEN = hand('Bolt', 'Bolt', 'Mountain', 'Mountain', 'Spike', 'Guide', 'Swiftspear');

describe('protocol: mulligan facts (numbers only)', () => {
  it('reads the kept hand size and the mulligan count', () => {
    expect(project(event({ type: 'HAND_KEPT', playerIndex: '0', amount: 6 }))).toEqual([
      { kind: 'hand-kept', seat: '0', handSize: 6 },
    ]);
    expect(project(event({ type: 'HAND_SETTLED', playerIndex: '1', amount: 5, mulligans: 2 }))).toEqual([
      { kind: 'hand-settled', seat: '1', handSize: 5, mulligans: 2 },
    ]);
  });

  it('drops what it cannot trust, keeping HAND_KEPT without a size', () => {
    expect(project(event({ type: 'HAND_KEPT', playerIndex: '0', amount: 'six' }))).toEqual([
      { kind: 'hand-kept', seat: '0' },
    ]);
    for (const bad of [
      { amount: 7 },
      { amount: 7, mulligans: -1 },
      { amount: 99, mulligans: 0 },
      { amount: 6.5, mulligans: 1 },
      { amount: 7, mulligans: 0, playerIndex: 'x' },
    ])
      expect(project(event({ type: 'HAND_SETTLED', playerIndex: '0', ...bad }))).toEqual([]);
  });

  it('crosses the bridge only in the strict shape', () => {
    const settled = { kind: 'hand-settled', seat: '0', handSize: 6, mulligans: 1 };
    expect(PublicGameMessageSchema.safeParse(settled).success).toBe(true);
    expect(PublicGameMessageSchema.safeParse({ ...settled, cards: ['Bolt'] }).success).toBe(false);
    expect(PublicGameMessageSchema.safeParse({ ...settled, mulligans: 21 }).success).toBe(false);
    expect(PublicGameMessageSchema.safeParse({ kind: 'hand-kept', seat: '0', handSize: 7 }).success).toBe(
      true,
    );
  });
});

describe('OpeningHandCapture', () => {
  it('locks a 7-card keep at once (no mulligan)', () => {
    const c = new OpeningHandCapture();
    c.observe(SEVEN);
    c.kept(7);
    expect(c.opening).toEqual(['Bolt', 'Bolt', 'Mountain', 'Mountain', 'Spike', 'Guide', 'Swiftspear']);
    c.observe(SEVEN.slice(1));
    expect(c.opening).toHaveLength(7); // locked: a later state never rewrites it
  });

  it('leaves the bottomed card out of a mulligan to 6', () => {
    const c = new OpeningHandCapture();
    c.observe(SEVEN);
    c.kept(6);
    expect(c.opening).toBeNull(); // the card to bottom is still in hand
    c.observe(SEVEN.filter((x) => x.name !== 'Spike'));
    c.settled(6, 1);
    expect(c.opening).toHaveLength(6);
    expect(c.opening).not.toContain('Spike');
    expect(c.mulligans).toBe(1);
  });

  it('still finds the kept hand when a land was played before any state after the bottom', () => {
    const c = new OpeningHandCapture();
    c.observe(SEVEN);
    c.kept(6);
    c.turnBegan();
    // Spike bottomed, then a Mountain played (on the battlefield): 5 in hand + 1 on the board.
    c.observe([...SEVEN.filter((x) => x.name !== 'Spike' && x.id !== 3), card(3, 'Mountain', 'battlefield')]);
    expect(c.opening).toHaveLength(6);
    expect(c.opening?.filter((n) => n === 'Mountain')).toHaveLength(2);
  });

  it('never counts a card drawn after keeping in the opening hand, but reports it in hand', () => {
    const c = new OpeningHandCapture();
    c.observe(SEVEN);
    c.kept(7);
    const inHand = c.observe([...SEVEN, card(50, 'Lava Spike')]);
    expect(inHand).toContain('Lava Spike');
    expect(c.opening).not.toContain('Lava Spike');
  });

  it('records nothing for a game joined after the keep (fail closed)', () => {
    const late = new OpeningHandCapture();
    late.enterGame(1, 3);
    late.observe(SEVEN);
    late.kept(7);
    expect(late.opening).toBeNull();
    expect(late.observe(SEVEN)).toBeNull();

    const missedKeep = new OpeningHandCapture();
    missedKeep.turnBegan();
    missedKeep.observe(SEVEN);
    missedKeep.settled(7, 0);
    expect(missedKeep.opening).toBeNull();
    expect(missedKeep.mulligans).toBe(0); // the client's count is still exact
  });

  it('needs a hand seen before the keep, and returns no in-hand cards before the lock', () => {
    const c = new OpeningHandCapture();
    c.kept(7);
    expect(c.observe(SEVEN)).toBeNull();
    expect(c.opening).toBeNull();
  });

  it('starts over for the next game', () => {
    const c = new OpeningHandCapture();
    c.observe(SEVEN);
    c.settled(7, 0);
    c.enterGame(2, 0);
    c.observe(hand('Kor Firewalker', 'Bolt', 'Mountain', 'Mountain', 'Guide', 'Spike'));
    c.settled(6, 1);
    expect(c.opening?.[0]).toBe('Kor Firewalker');
    expect(c.mulligans).toBe(1);
  });
});

describe('MatchSession: opening hand, mulligans and cards in hand', () => {
  const session = () => {
    const s = new MatchSession({
      now: () => new Date(0),
      newId: () => '00000000-0000-4000-8000-000000000001',
    });
    s.observe({ type: 'game-started', onThePlay: true });
    return s;
  };

  it('keeps the first opening hand, adds it to the cards in hand, and stays schema-valid', () => {
    const s = session();
    s.observe({ type: 'opening-hand', cards: [{ name: 'Bolt', count: 2 }] });
    s.observe({ type: 'opening-hand', cards: [{ name: 'Spike', count: 1 }] });
    s.observe({ type: 'mulligans', count: 1 });
    s.observe({
      type: 'own-cards-in-hand',
      cards: [
        { name: 'Bolt', count: 1 },
        { name: 'Guide', count: 1 },
      ],
    });
    const game = s.current?.games[0];
    expect(game?.openingHand).toEqual([{ name: 'Bolt', count: 2 }]);
    expect(game?.mulligans).toBe(1);
    expect(game?.ownCardsInHand).toEqual([
      { name: 'Bolt', count: 2 },
      { name: 'Guide', count: 1 },
    ]);
    expect(MatchSchema.safeParse(s.current).success).toBe(true);
  });

  it('ignores cards in hand without an opening hand, and an invalid mulligan count', () => {
    const s = session();
    s.observe({ type: 'own-cards-in-hand', cards: [{ name: 'Bolt', count: 1 }] });
    s.observe({ type: 'mulligans', count: -1 });
    const game = s.current?.games[0];
    expect(game?.ownCardsInHand).toBeUndefined();
    expect(game?.mulligans).toBeUndefined();
  });
});

describe('MatchSchema: the new game fields', () => {
  const base = {
    id: '00000000-0000-4000-8000-000000000001',
    startedAt: '2026-12-01T00:00:00.000Z',
    format: 'modern',
    games: [{ number: 1, onThePlay: true, opponentCardsSeen: [] }],
  };
  const withGame = (extra: Record<string, unknown>) => ({ ...base, games: [{ ...base.games[0], ...extra }] });

  it('accepts a recorded opening hand, mulligans and cards in hand', () => {
    const ok = withGame({
      openingHand: [{ name: 'Bolt', count: 2 }],
      mulligans: 1,
      ownCardsInHand: [{ name: 'Bolt', count: 3 }],
    });
    expect(MatchSchema.safeParse(ok).success).toBe(true);
    expect(MatchSchema.safeParse(base).success).toBe(true); // older matches: all optional
  });

  it('rejects malformed values', () => {
    for (const bad of [
      { mulligans: -1 },
      { mulligans: 1.5 },
      { mulligans: 21 },
      { openingHand: [{ name: '', count: 1 }] },
      { openingHand: Array.from({ length: 21 }, (_, i) => ({ name: `C${i}`, count: 1 })) },
      { ownCardsInHand: [{ name: 'Bolt', count: 0 }] },
    ])
      expect(MatchSchema.safeParse(withGame(bad)).success).toBe(false);
  });
});

describe('the recorded game (London mulligan to 6) end to end', () => {
  /** `started`: a GAME_STARTED before the deal, as the live stream sends (the capture trimmed it). */
  const play = (started: boolean) => {
    const events: SessionEvent[] = [];
    const t = new EndstepMatchTracker(
      { now: () => new Date(0), newId: () => '00000000-0000-4000-8000-000000000001' },
      (e) => events.push(e),
    );
    t.setViewerSeat(fixture.viewerSeat);
    if (started) t.handle({ kind: 'game-started', firstSeat: '1' });
    for (const frame of fixture.frames) for (const m of project(frame)) t.handle(m);
    t.handle({ kind: 'game-outcome', winnerSeat: fixture.viewerSeat });
    t.left();
    const done = events.find((e) => e.type === 'match-completed');
    if (done?.type !== 'match-completed') throw new Error('expected a completed match');
    return done.match;
  };

  it.each([
    ['opened at the deal (live order)', true],
    ['opened at turn 1 (page attached after GAME_STARTED)', false],
  ])(
    'saves the kept six without the bottomed card, the mulligan and the cards drawn since: %s',
    (_, started) => {
      const match = play(started);
      expect(MatchSchema.parse(match)).toEqual(match);
      const [game] = match.games;
      expect(game?.mulligans).toBe(1);
      expect(game?.openingHand?.reduce((n, e) => n + e.count, 0)).toBe(6);
      expect(game?.openingHand?.map((e) => e.name)).not.toContain('Lava Spike');
      expect(game?.openingHand).toContainEqual({ name: 'Mountain', count: 2 });
      // The Mountain drawn on turn 2 went through the hand.
      expect(game?.ownCardsInHand).toContainEqual({ name: 'Mountain', count: 3 });
      expect(game?.ownCardsInHand?.map((e) => e.name)).not.toContain('Lava Spike');
    },
  );

  it('shows why "seen" is wider: with the live order it holds the card put back', () => {
    const [game] = play(true).games;
    expect(game?.ownCardsSeen?.map((e) => e.name)).toContain('Lava Spike');
  });
});
