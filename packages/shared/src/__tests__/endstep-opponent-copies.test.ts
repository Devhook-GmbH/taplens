import { describe, expect, it } from 'vitest';
import type { SessionEvent } from '../domain/match-session.ts';
import { BRIDGE_SOURCE, BridgeEnvelopeSchema } from '../endstep/bridge.ts';
import { type NonCardObjects, type PublicGameMessage, projectFrame } from '../endstep/protocol.ts';
import { EndstepMatchTracker } from '../endstep/tracker.ts';

/**
 * Opponent copies in CARDS SEEN (ADR-0034): within a game, distinct instance ids (one physical card
 * moving between zones stays one copy); across the games of a match, the most seen in any one game.
 */

const memory: NonCardObjects = new Set();
const event = (payload: object): PublicGameMessage[] => {
  const p = projectFrame(JSON.stringify({ type: 'GAME_EVENT', protocolVersion: 1, payload }), memory);
  return p.kind === 'messages' ? [...p.messages] : [];
};
const cast = (cardName: string, cardId?: number) =>
  event({ type: 'SPELL_CAST', playerIndex: '1', cardName, ...(cardId === undefined ? {} : { cardId }) });
const move = (cardName: string, cardId: number, fromZone: string, toZone: string) =>
  event({ type: 'CARD_ZONE_CHANGE', zoneOwnerIndex: '1', cardName, cardId, fromZone, toZone });

const tracker = () => {
  const events: SessionEvent[] = [];
  const t = new EndstepMatchTracker(
    { now: () => new Date(Date.UTC(2026, 11, 16)), newId: () => '00000000-0000-4000-8000-000000000034' },
    (e) => events.push(e),
  );
  t.setViewerSeat('0');
  const feed = (messages: PublicGameMessage[]) => {
    for (const m of messages) t.handle(m);
  };
  const startGame = () => feed(event({ type: 'GAME_STARTED', playerIndex: '0' }));
  const endGame = (winner: '0' | '1') => feed(event({ type: 'GAME_OUTCOME', playerIndex: winner }));
  /** CARDS SEEN as the overlay counts them: name → copies (1 when not listed in `opponentCopies`). */
  const copies = () => {
    const game = t.game;
    const listed = new Map((game?.opponentCopies ?? []).map((c) => [c.name, c.count]));
    return Object.fromEntries((game?.opponentCards ?? []).map((name) => [name, listed.get(name) ?? 1]));
  };
  return { t, events, feed, startGame, endGame, copies };
};

describe('opponent copies within one game', () => {
  it('two distinct copies of the same card ⇒ 2x', () => {
    const { feed, startGame, copies } = tracker();
    startGame();
    feed(cast('Satyr Wayfinder', 101));
    feed(cast('Satyr Wayfinder', 102));
    expect(copies()).toEqual({ 'Satyr Wayfinder': 2 });
  });

  it('one card recurring, reanimated or bounced stays 1x (same instance id across zones)', () => {
    const { feed, startGame, copies } = tracker();
    startGame();
    feed(cast('Satyr Wayfinder', 101));
    feed(move('Satyr Wayfinder', 101, 'Stack', 'Battlefield'));
    feed(move('Satyr Wayfinder', 101, 'Battlefield', 'Graveyard')); // dies
    feed(move('Satyr Wayfinder', 101, 'Graveyard', 'Battlefield')); // reanimated
    feed(move('Satyr Wayfinder', 101, 'Battlefield', 'Hand')); // bounced
    feed(cast('Satyr Wayfinder', 101)); // recast
    expect(copies()).toEqual({ 'Satyr Wayfinder': 1 });
  });

  it('counts up to four copies, one per instance; lands too', () => {
    const { feed, startGame, copies } = tracker();
    startGame();
    for (const id of [1, 2, 3, 4]) feed(cast('Lightning Bolt', id));
    for (const id of [7, 8])
      feed(event({ type: 'LAND_PLAYED', playerIndex: '1', cardName: 'Mountain', cardId: id }));
    expect(copies()).toEqual({ 'Lightning Bolt': 4, Mountain: 2 });
  });

  it('without an instance id: seen counts as one copy, never more (clean fallback)', () => {
    const { feed, startGame, copies } = tracker();
    startGame();
    feed(cast('Satyr Wayfinder'));
    feed(cast('Satyr Wayfinder'));
    expect(copies()).toEqual({ 'Satyr Wayfinder': 1 });
    // Ids that do arrive still count; an id-less sighting adds nothing on top of them.
    feed(cast('Satyr Wayfinder', 101));
    feed(cast('Satyr Wayfinder', 102));
    feed(cast('Satyr Wayfinder'));
    expect(copies()).toEqual({ 'Satyr Wayfinder': 2 });
  });

  it('a reveal names copies by their ids; casting a revealed copy later does not add one', () => {
    const { feed, startGame, copies, t } = tracker();
    startGame();
    // Duress: the opponent's hand, names aligned with ids.
    feed(
      event({
        type: 'CARD_REVEALED',
        cardNames: ['Snuff Out', 'Counterspell', 'Snuff Out'],
        cardIds: [41, 42, 43],
        playerIndex: '1',
      }),
    );
    expect(copies()).toEqual({ 'Snuff Out': 2, Counterspell: 1 });
    feed(cast('Snuff Out', 41));
    expect(copies()).toEqual({ 'Snuff Out': 2, Counterspell: 1 });
    expect(t.game?.opponentRevealed).toEqual(['Counterspell']); // played ⇒ no longer reveal-only
  });

  it('tokens and the viewer’s own cards are never counted', () => {
    const { feed, startGame, copies } = tracker();
    startGame();
    feed(event({ type: 'TOKEN_CREATED', cardIds: [500] }));
    feed(move('Satyr Wayfinder', 500, 'Stack', 'Battlefield')); // a token copy of the card
    feed(cast('Satyr Wayfinder', 101));
    feed(event({ type: 'SPELL_CAST', playerIndex: '0', cardName: 'Satyr Wayfinder', cardId: 9 }));
    expect(copies()).toEqual({ 'Satyr Wayfinder': 1 });
  });

  it('a full state (page joined mid-game, reconnect) counts instances, not repeats of the same one', () => {
    const { feed, startGame, copies } = tracker();
    startGame();
    const state = () =>
      projectFrame(
        JSON.stringify({
          type: 'GAME_STATE',
          protocolVersion: 1,
          payload: {
            players: [
              { id: '0', battlefield: [] },
              {
                id: '1',
                battlefield: [
                  { id: 101, name: 'Satyr Wayfinder', ownerId: '1' },
                  { id: 102, name: 'Satyr Wayfinder', ownerId: '1' },
                  { id: 600, name: 'Satyr Wayfinder', ownerId: '1', isToken: true },
                ],
                graveyard: [{ name: 'Stinkweed Imp', ownerId: '1' }],
              },
            ],
          },
        }),
        memory,
      );
    for (let i = 0; i < 2; i++) {
      const p = state();
      if (p.kind === 'messages') feed([...p.messages]);
    }
    feed(cast('Satyr Wayfinder', 101));
    expect(copies()).toEqual({ 'Satyr Wayfinder': 2, 'Stinkweed Imp': 1 });
  });
});

describe('opponent copies across the games of a Bo3: the most seen in one game, never a sum', () => {
  it('2 copies in G1 and 1 in G2 ⇒ 2x; a 3rd distinct copy in G2 ⇒ 3x', () => {
    const { feed, startGame, endGame, copies } = tracker();
    startGame();
    feed(cast('Satyr Wayfinder', 101));
    feed(cast('Satyr Wayfinder', 102));
    endGame('1');
    expect(copies()).toEqual({ 'Satyr Wayfinder': 2 }); // between games, still 2x

    startGame();
    // Instance ids restart each game: the same numbers are other cards, not the same ones.
    feed(cast('Satyr Wayfinder', 101));
    expect(copies()).toEqual({ 'Satyr Wayfinder': 2 }); // max(2, 1), not 3
    feed(cast('Satyr Wayfinder', 102));
    expect(copies()).toEqual({ 'Satyr Wayfinder': 2 }); // max(2, 2)
    feed(cast('Satyr Wayfinder', 103));
    expect(copies()).toEqual({ 'Satyr Wayfinder': 3 }); // max(2, 3)
  });

  it('a card seen only in an earlier game keeps its count; the next match starts from scratch', () => {
    const { feed, startGame, endGame, copies, events } = tracker();
    startGame();
    feed(cast('Satyr Wayfinder', 101));
    feed(cast('Satyr Wayfinder', 102));
    endGame('1');
    startGame();
    feed(cast('Stinkweed Imp', 5));
    expect(copies()).toEqual({ 'Satyr Wayfinder': 2, 'Stinkweed Imp': 1 });
    endGame('1'); // 0–2: the match is over and saved
    expect(events.map((e) => e.type)).toEqual(['match-completed']);
    // The saved match is unchanged: one name per game, copies are an overlay view only.
    const done = events[0];
    if (done?.type !== 'match-completed') throw new Error('expected a completed match');
    expect(done.match.games.map((g) => g.opponentCardsSeen)).toEqual([
      ['Satyr Wayfinder'],
      ['Stinkweed Imp'],
    ]);

    startGame();
    feed(cast('Satyr Wayfinder', 101));
    expect(copies()).toEqual({ 'Satyr Wayfinder': 1 });
  });
});

describe('the bridge carries instance ids', () => {
  const envelope = (messages: unknown[]) =>
    BridgeEnvelopeSchema.safeParse({ source: BRIDGE_SOURCE, version: 1, kind: 'messages', messages }).success;

  it('accepts a card id on a public card and aligned ids on a board, bounded', () => {
    expect(envelope([{ kind: 'card-public', seat: '1', card: 'Satyr Wayfinder', id: 101 }])).toBe(true);
    expect(envelope([{ kind: 'board', seat: '1', cards: ['A', 'A'], ids: [1, null] }])).toBe(true);
    expect(envelope([{ kind: 'card-public', seat: '1', card: 'X', id: -1 }])).toBe(false);
    expect(envelope([{ kind: 'card-public', seat: '1', card: 'X', id: 1.5 }])).toBe(false);
    expect(envelope([{ kind: 'board', seat: '1', cards: ['A'], ids: ['1'] }])).toBe(false);
    expect(envelope([{ kind: 'board', seat: '1', cards: ['A'], ids: Array(201).fill(1) }])).toBe(false);
  });
});
