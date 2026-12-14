import { describe, expect, it } from 'vitest';
import { type MatchObservation, MatchSession, type SessionEvent } from '../domain/match-session.ts';
import { BRIDGE_SOURCE, BRIDGE_VERSION, BridgeEnvelopeSchema } from '../endstep/bridge.ts';
import { type PublicGameMessage, projectFrame } from '../endstep/protocol.ts';
import { EndstepMatchTracker } from '../endstep/tracker.ts';
import { MatchSchema } from '../schemas/match.ts';

const deps = () => {
  let tick = 0;
  return {
    now: () => new Date(Date.UTC(2026, 11, 14, 20, 0, tick++)),
    newId: () => '00000000-0000-4000-8000-000000000001',
  };
};
const finish = (s: MatchSession, observations: MatchObservation[]) => {
  let last: SessionEvent | null = null;
  for (const o of observations) last = s.observe(o) ?? last;
  const end = s.observe({ type: 'left' }) ?? last;
  if (end?.type !== 'match-completed') throw new Error('match not completed');
  return end.match;
};

describe('match format observations (ADR-0019)', () => {
  it('applies a format seen before the match starts, protocol over deck size', () => {
    const match = finish(new MatchSession(deps()), [
      { type: 'format', format: 'commander', source: 'deck-size' },
      { type: 'format', format: 'standard', source: 'protocol' },
      { type: 'format', format: 'commander', source: 'deck-size' },
      { type: 'game-started', onThePlay: true },
      { type: 'game-ended', result: 'win' },
    ]);
    expect(match).toMatchObject({ format: 'standard', formatSource: 'protocol' });
    expect(MatchSchema.parse(match)).toEqual(match);
  });

  it('upgrades deck size to protocol during the match, never the reverse', () => {
    const match = finish(new MatchSession(deps()), [
      { type: 'game-started', onThePlay: true },
      { type: 'format', format: 'commander', source: 'deck-size' },
      { type: 'format', format: 'pauper', source: 'protocol' },
      { type: 'format', format: 'limited', source: 'deck-size' },
      { type: 'game-ended', result: 'loss' },
    ]);
    expect(match).toMatchObject({ format: 'pauper', formatSource: 'protocol' });
  });

  it('keeps a format reported at game start and ignores "other"', () => {
    const match = finish(new MatchSession(deps()), [
      { type: 'game-started', onThePlay: true, format: 'modern' },
      { type: 'format', format: 'other', source: 'protocol' },
      { type: 'format', format: 'legacy', source: 'protocol' },
      { type: 'game-ended', result: 'win' },
    ]);
    expect(match.format).toBe('modern');
    expect(match.formatSource).toBeUndefined();
  });
});

describe('own cards seen per game', () => {
  it('records the most copies seen at once per name, per game, and ignores junk', () => {
    const match = finish(new MatchSession(deps()), [
      { type: 'own-cards', cards: [{ name: 'Ignored', count: 1 }] }, // no game open yet
      { type: 'game-started', onThePlay: true },
      {
        type: 'own-cards',
        cards: [
          { name: 'Goblin Guide', count: 1 },
          { name: ' ', count: 1 },
        ],
      },
      {
        type: 'own-cards',
        cards: [
          { name: 'Goblin Guide', count: 2 },
          { name: 'Lava Spike', count: 0 },
        ],
      },
      {
        type: 'own-cards',
        cards: [
          { name: 'Goblin Guide', count: 1 },
          { name: 'Mountain', count: 3 },
        ],
      },
      { type: 'game-ended', result: 'win' },
      { type: 'game-started', onThePlay: false },
      { type: 'own-cards', cards: [{ name: 'Smash to Smithereens', count: 1 }] },
      { type: 'game-ended', result: 'win' },
    ]);
    expect(match.games[0]?.ownCardsSeen).toEqual([
      { name: 'Goblin Guide', count: 2 },
      { name: 'Mountain', count: 3 },
    ]);
    expect(match.games[1]?.ownCardsSeen).toEqual([{ name: 'Smash to Smithereens', count: 1 }]);
    expect(MatchSchema.parse(match)).toEqual(match);
  });

  it('caps the distinct names kept per game', () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ name: `Card ${i}`, count: 1 }));
    const match = finish(new MatchSession(deps()), [
      { type: 'game-started', onThePlay: true },
      { type: 'own-cards', cards: many },
      { type: 'game-ended', result: 'win' },
    ]);
    expect(match.games[0]?.ownCardsSeen).toHaveLength(250);
  });
});

const ownCards = (
  librarySize: number,
  cards: { id: number; name: string }[],
  complete = true,
): PublicGameMessage => ({
  kind: 'own-cards',
  seat: '0',
  librarySize,
  handSize: cards.length,
  complete,
  cards: cards.map((c) => ({ ...c, zone: 'hand' as const })),
});

describe('tracker: own cards, deck size and the client format label', () => {
  const run = (messages: PublicGameMessage[]) => {
    const events: SessionEvent[] = [];
    const t = new EndstepMatchTracker(deps(), (e) => events.push(e));
    t.setViewerSeat('0');
    for (const m of messages) t.handle(m);
    return { t, events };
  };

  it('counts copies by distinct instance id and reads Commander from a 100-card deck', () => {
    const { t, events } = run([
      { kind: 'game-started', firstSeat: '0' },
      ownCards(93, [
        { id: 1, name: 'Sol Ring' },
        { id: 2, name: 'Arcane Signet' },
        { id: 3, name: 'Forest' },
        { id: 4, name: 'Forest' },
        { id: 5, name: 'Forest' },
        { id: 6, name: 'Cultivate' },
        { id: 7, name: 'Command Tower' },
      ]),
      { kind: 'card-public', seat: '1', card: 'Counterspell' },
    ]);
    expect(t.game?.format).toBe('commander');
    t.handle({ kind: 'game-outcome', winnerSeat: '0' });
    t.left();
    const done = events.find((e) => e.type === 'match-completed');
    if (done?.type !== 'match-completed') throw new Error('not completed');
    expect(done.match).toMatchObject({ format: 'commander', formatSource: 'deck-size' });
    expect(done.match.games[0]?.ownCardsSeen).toContainEqual({ name: 'Forest', count: 3 });
  });

  it('does not infer a format from an incomplete view, and takes the protocol label', () => {
    const { t } = run([
      { kind: 'game-started', firstSeat: '1' },
      ownCards(33, [{ id: 1, name: 'Island' }], false),
      { kind: 'own-cards', seat: '1', librarySize: 50, handSize: 0, complete: true, cards: [] },
    ]);
    expect(t.game?.format).toBe('other');
    t.handle({ kind: 'match-format', format: 'pioneer' });
    expect(t.game?.format).toBe('pioneer');
  });
});

describe('protocol projection of the format label', () => {
  const state = (payload: object) =>
    projectFrame(JSON.stringify({ type: 'GAME_STATE', protocolVersion: 1, payload }));

  it('projects a known label from the state or its match score, as one of our formats only', () => {
    expect(state({ format: 'Pioneer' })).toEqual({
      kind: 'messages',
      messages: [{ kind: 'match-format', format: 'pioneer' }],
    });
    expect(state({ matchScore: { gameFormat: 'HISTORIC_BRAWL' } })).toEqual({
      kind: 'messages',
      messages: [{ kind: 'match-format', format: 'commander' }],
    });
    expect(state({ format: 'my secret lobby name' })).toEqual({ kind: 'ignored' });
    expect(state({ format: 42 })).toEqual({ kind: 'ignored' });
  });

  it('the bridge accepts the format message with our enum values only', () => {
    const envelope = (format: unknown) => ({
      source: BRIDGE_SOURCE,
      version: BRIDGE_VERSION,
      kind: 'messages',
      messages: [{ kind: 'match-format', format }],
    });
    expect(BridgeEnvelopeSchema.safeParse(envelope('modern')).success).toBe(true);
    expect(BridgeEnvelopeSchema.safeParse(envelope('Modern')).success).toBe(false);
    expect(
      BridgeEnvelopeSchema.safeParse({
        ...envelope('modern'),
        messages: [{ kind: 'match-format', format: 'modern', name: 'x' }],
      }).success,
    ).toBe(false);
  });
});
