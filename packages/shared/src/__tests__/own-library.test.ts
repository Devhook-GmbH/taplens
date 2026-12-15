import { describe, expect, it } from 'vitest';
import fixture from '../endstep/fixtures/game-stream-draw-odds.json' with { type: 'json' };
import { type Decklist, OwnLibraryTracker } from '../endstep/own-library.ts';
import { type PublicGameMessage, projectFrame } from '../endstep/protocol.ts';
import { EndstepMatchTracker } from '../endstep/tracker.ts';

const deck: Decklist = new Map(fixture.deck.map(({ name, count }) => [name, count]));

const stream = (frames: readonly unknown[]): PublicGameMessage[] =>
  frames.flatMap((f) => {
    const p = projectFrame(JSON.stringify(f));
    return p.kind === 'messages' ? [...p.messages] : [];
  });

const replay = (messages: readonly PublicGameMessage[], viewer = '0') => {
  const t = new EndstepMatchTracker({ now: () => new Date(0), newId: () => 'id' }, () => undefined);
  t.setViewerSeat(viewer);
  for (const m of messages) t.handle(m);
  return t;
};

const own = (
  cards: ReadonlyArray<readonly [number, string, 'hand' | 'battlefield' | 'graveyard' | 'exile' | 'stack']>,
  librarySize: number,
  complete = true,
) =>
  ({
    kind: 'own-cards',
    seat: '0',
    librarySize,
    handSize: cards.filter(([, , z]) => z === 'hand').length,
    complete,
    cards: cards.map(([id, name, zone]) => ({ id, name, zone })),
  }) as const;

/** A 10-card toy deck: 6 Mountain, 4 Shock. */
const toy: Decklist = new Map([
  ['Mountain', 6],
  ['Shock', 4],
]);
const opening = own(
  [
    [1, 'Mountain', 'hand'],
    [2, 'Shock', 'hand'],
    [3, 'Mountain', 'hand'],
  ],
  7,
);

describe('own library on the recorded game (mulligan to 6, two turns)', () => {
  const messages = stream(fixture.frames);

  it('projects the viewer’s hand by name and never the opponent’s', () => {
    const owners = new Set(messages.filter((m) => m.kind === 'own-cards').map((m) => m.seat));
    expect(owners).toEqual(new Set(['0']));
    const all = JSON.stringify(messages);
    expect(all).not.toContain('Hidden card');
  });

  it('reconstructs the library, approximate after the mulligan bottom (positions not tracked)', () => {
    const view = replay(messages).libraryView(deck);
    if (view.status !== 'approximate') throw new Error(`expected approximate odds, got ${view.status}`);
    // 60 − hand (Chain Lightning, Lightning Bolt, Monastery Swiftspear, 2 Mountain) − battlefield
    // (Mountain, Goblin Guide) = 53 in the library, the bottomed Lava Spike among them.
    expect(view.librarySize).toBe(53);
    const pool = new Map(view.pool);
    expect([...pool.values()].reduce((a, b) => a + b, 0)).toBe(53);
    expect(pool.get('Lava Spike')).toBe(4);
    expect(pool.get('Mountain')).toBe(17);
    expect(pool.get('Goblin Guide')).toBe(3);
    expect(pool.get('Lightning Bolt')).toBe(3);
    expect(pool.get('Shock')).toBe(4);
  });

  it('keeps the last consistent library while a spell is being paid for (card in no zone)', () => {
    const payIndex = fixture.frames.findIndex(
      (f) => f.type === 'GAME_STATE' && f.payload.pendingAction?.type === 'PAY_MANA',
    );
    expect(payIndex).toBeGreaterThan(0);
    const view = replay(stream(fixture.frames.slice(0, payIndex + 1))).libraryView(deck);
    expect(view.status).toBe('approximate'); // the game had a mulligan bottom: never 'waiting'
  });

  it('refuses a deck that is not the one being played', () => {
    const smaller = new Map(deck);
    smaller.set('Mountain', 19);
    expect(replay(messages).libraryView(smaller)).toEqual({ status: 'unavailable', reason: 'deck-mismatch' });
    const swapped = new Map(deck);
    swapped.delete('Goblin Guide');
    swapped.set('Rift Bolt', 8);
    expect(replay(messages).libraryView(swapped)).toEqual({ status: 'unavailable', reason: 'deck-mismatch' });
  });

  it('needs an active deck and the opening hand', () => {
    expect(replay(messages).libraryView(null)).toEqual({ status: 'unavailable', reason: 'no-deck' });
    const fromTurn2 = stream(
      fixture.frames.slice(fixture.frames.findIndex((f) => f.payload.type === 'TURN_BEGAN') + 1),
    );
    expect(replay(fromTurn2).libraryView(deck)).toEqual({ status: 'unavailable', reason: 'attached-late' });
  });
});

describe('OwnLibraryTracker rules', () => {
  it('computes the library from deck − known cards', () => {
    const t = new OwnLibraryTracker();
    t.enterGame(1, 0);
    t.observe(opening);
    expect(t.view(toy)).toEqual({
      status: 'exact',
      librarySize: 7,
      pool: [
        ['Mountain', 4],
        ['Shock', 3],
      ],
    });
  });

  it('is unavailable after game 1 (sideboarding is invisible) and resets on a new game', () => {
    const t = new OwnLibraryTracker();
    t.enterGame(2, 0);
    t.observe(opening);
    expect(t.view(toy)).toEqual({ status: 'unavailable', reason: 'not-game-one' });
    t.enterGame(1, 0);
    expect(t.view(toy)).toEqual({ status: 'unavailable', reason: 'waiting' });
  });

  it('starts over on a rematch (turn 0 after the game had begun)', () => {
    const t = new OwnLibraryTracker();
    t.enterGame(1, 0);
    t.observe(opening);
    t.enterGame(1, 3);
    t.touched({ kind: 'library-touched', seat: '0', reason: 'to-library', fromZone: null, cardIds: [] });
    expect(t.view(toy).status).toBe('approximate');
    t.enterGame(1, 0);
    t.observe(opening);
    expect(t.view(toy).status).toBe('exact');
  });

  it('keeps approximate odds for the game when a card is put into the library after the opening', () => {
    const t = new OwnLibraryTracker();
    t.enterGame(1, 0);
    t.observe(opening);
    t.turnBegan();
    t.touched({ kind: 'library-touched', seat: '0', reason: 'to-library', fromZone: 'Hand', cardIds: [2] });
    t.observe(
      own(
        [
          [1, 'Mountain', 'hand'],
          [3, 'Mountain', 'hand'],
        ],
        8,
      ),
    );
    // Brainstorm-like: the Shock went back (on top, say). The composition is still exact.
    expect(t.view(toy)).toEqual({
      status: 'approximate',
      librarySize: 8,
      pool: [
        ['Mountain', 4],
        ['Shock', 4],
      ],
    });
    t.observe(own([[1, 'Mountain', 'hand']], 9)); // still approximate for the rest of the game
    expect(t.view(toy).status).toBe('approximate');
  });

  it('ignores cards shuffled back by a mulligan before keeping', () => {
    const t = new OwnLibraryTracker();
    t.enterGame(1, 0);
    t.observe(opening);
    t.touched({ kind: 'library-touched', seat: '0', reason: 'to-library', fromZone: 'Hand', cardIds: [] });
    t.observe(
      own(
        [
          [4, 'Shock', 'hand'],
          [5, 'Shock', 'hand'],
          [6, 'Mountain', 'hand'],
        ],
        7,
      ),
    );
    expect(t.view(toy).status).toBe('exact');
  });

  it('turns approximate on any put-back after keeping, whatever left the hand', () => {
    const t = new OwnLibraryTracker();
    t.enterGame(1, 0);
    t.observe(opening);
    t.handKept();
    t.touched({ kind: 'library-touched', seat: '0', reason: 'to-library', fromZone: 'Hand', cardIds: [] });
    expect(t.view(toy).status).toBe('approximate'); // still in flight
    t.observe(opening); // nothing left the hand yet
    expect(t.view(toy).status).toBe('approximate');
    t.observe(own([[1, 'Mountain', 'hand']], 9)); // two left, one announced (a manual move)
    // Plain copies left / cards in library, no guess about the bottom.
    expect(t.view(toy)).toEqual({
      status: 'approximate',
      librarySize: 9,
      pool: [
        ['Mountain', 5],
        ['Shock', 4],
      ],
    });
  });

  it('turns approximate on revealed cards until they are seen outside the library', () => {
    const t = new OwnLibraryTracker();
    t.enterGame(1, 0);
    t.observe(opening);
    t.turnBegan();
    t.touched({ kind: 'library-touched', seat: '0', reason: 'revealed', fromZone: null, cardIds: [9] });
    t.observe(opening);
    expect(t.view(toy).status).toBe('approximate'); // known on top
    t.observe(
      own([...opening.cards.map((c) => [c.id, c.name, c.zone] as const), [9, 'Mountain', 'hand']], 6),
    );
    expect(t.view(toy).status).toBe('exact');
    t.touched({ kind: 'library-touched', seat: '0', reason: 'revealed', fromZone: null, cardIds: [] });
    expect(t.view(toy).status).toBe('approximate');
  });

  it('waits while an own card cannot be identified, or a card is in flight and the library moved', () => {
    const t = new OwnLibraryTracker();
    t.enterGame(1, 0);
    t.observe(opening);
    t.turnBegan();
    t.observe({ ...opening, complete: false });
    expect(t.view(toy)).toEqual({ status: 'unavailable', reason: 'waiting' });
    t.observe(own([[1, 'Mountain', 'hand']], 6)); // 1 known + 6 ≠ 10, library changed
    expect(t.view(toy)).toEqual({ status: 'unavailable', reason: 'waiting' });
    expect(new OwnLibraryTracker().view(toy)).toEqual({ status: 'unavailable', reason: 'waiting' });
    expect(new OwnLibraryTracker().view(new Map())).toEqual({ status: 'unavailable', reason: 'no-deck' });
  });

  it('a London mulligan bottom: copies left / cards in library, ~ until the game ends', () => {
    const t = new OwnLibraryTracker();
    t.enterGame(1, 0);
    t.observe(opening);
    t.handKept();
    t.touched({ kind: 'library-touched', seat: '0', reason: 'to-library', fromZone: 'Hand', cardIds: [] });
    t.observe(
      own(
        [
          [1, 'Mountain', 'hand'],
          [3, 'Mountain', 'hand'],
        ],
        8,
      ),
    ); // Shock #2 bottomed
    expect(t.view(toy)).toEqual({
      status: 'approximate',
      librarySize: 8,
      pool: [
        ['Mountain', 4],
        ['Shock', 4], // the bottomed one counts like any other copy
      ],
    });
    t.turnBegan();
    // Everything but the bottomed Shock was drawn.
    const all = [4, 5, 6, 7, 8, 9, 10].map(
      (id, i) => [id, i < 4 ? 'Mountain' : 'Shock', 'graveyard'] as const,
    );
    t.observe(own([[1, 'Mountain', 'hand'], [3, 'Mountain', 'hand'], ...all], 1));
    expect(t.view(toy)).toEqual({ status: 'approximate', librarySize: 1, pool: [['Shock', 1]] });
    t.observe(own([[1, 'Mountain', 'hand'], [3, 'Mountain', 'hand'], [2, 'Shock', 'hand'], ...all], 0));
    expect(t.view(toy)).toEqual({ status: 'approximate', librarySize: 0, pool: [] });
    t.enterGame(2, 0); // a new game starts random again
    t.observe(opening);
    expect(t.view(toy, { sideboarded: true }).status).toBe('exact');
  });

  it('flags more copies than the deck holds', () => {
    const t = new OwnLibraryTracker();
    t.enterGame(1, 0);
    t.observe(
      own(
        [
          [1, 'Shock', 'hand'],
          [2, 'Shock', 'hand'],
          [3, 'Shock', 'hand'],
          [4, 'Shock', 'hand'],
          [5, 'Shock', 'hand'],
        ],
        5,
      ),
    );
    expect(t.view(toy)).toEqual({ status: 'unavailable', reason: 'deck-mismatch' });
  });
});
