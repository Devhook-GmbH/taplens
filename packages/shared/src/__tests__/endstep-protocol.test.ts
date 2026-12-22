import { describe, expect, it } from 'vitest';
import { BRIDGE_SOURCE, BridgeEnvelopeSchema } from '../endstep/bridge.ts';
import fixture from '../endstep/fixtures/game-stream-bo3.json' with { type: 'json' };
import oddsFixture from '../endstep/fixtures/game-stream-draw-odds.json' with { type: 'json' };
import {
  isActionSocketUrl,
  isGameSocketUrl,
  type NonCardObjects,
  type PublicGameMessage,
  projectFrame,
} from '../endstep/protocol.ts';

const project = (frame: unknown) => projectFrame(JSON.stringify(frame));
const messages = (frame: unknown): PublicGameMessage[] => {
  const p = project(frame);
  return p.kind === 'messages' ? [...p.messages] : [];
};

describe('isGameSocketUrl (only the game stream is ever read)', () => {
  it('accepts the game socket of any cell', () => {
    expect(isGameSocketUrl('wss://c1.endstep.cc/play/forge-b-m-1/ws')).toBe(true);
    expect(isGameSocketUrl('wss://endstep.cc/play/engine_2/ws')).toBe(true);
  });

  it('rejects auth/lobby sockets, other hosts and insecure or malformed URLs', () => {
    for (const url of [
      'wss://endstep.cc/ws?mv=1&cap=reauth',
      'wss://c1.endstep.cc/ws',
      'wss://evil.example/play/x/ws',
      'wss://endstep.cc.evil.example/play/x/ws',
      'ws://c1.endstep.cc/play/x/ws',
      'wss://c1.endstep.cc/play/x/ws/extra',
      'not a url',
    ])
      expect(isGameSocketUrl(url), url).toBe(false);
  });
});

describe('isActionSocketUrl (the main socket, read for the sideboarding answer only)', () => {
  it('accepts the client’s main socket on its hosts, nothing else', () => {
    expect(isActionSocketUrl('wss://endstep.cc/ws?mv=1&cap=reauth')).toBe(true);
    expect(isActionSocketUrl('wss://c1.endstep.cc/ws')).toBe(true);
    for (const url of [
      'wss://c1.endstep.cc/play/x/ws',
      'wss://evil.example/ws',
      'ws://endstep.cc/ws',
      'wss://endstep.cc/ws/extra',
      'not a url',
    ])
      expect(isActionSocketUrl(url), url).toBe(false);
  });
});

describe('projectFrame (strict allow-list before the bridge)', () => {
  it('projects every fixture frame into bridge-valid public messages', () => {
    const projected = fixture.frames.flatMap(messages);
    expect(projected.map((m) => m.kind)).toEqual(
      expect.arrayContaining(['game-started', 'card-public', 'game-outcome', 'score']),
    );
    const envelope = {
      source: BRIDGE_SOURCE,
      version: 1,
      kind: 'messages',
      messages: projected.slice(0, 20),
    };
    expect(BridgeEnvelopeSchema.parse(envelope)).toEqual(envelope);
  });

  it('drops tokens, ids, names, messages and any unknown field', () => {
    const [msg] = messages({
      type: 'GAME_EVENT',
      protocolVersion: 1,
      matchId: 'secret-match',
      payload: {
        type: 'SPELL_CAST',
        playerIndex: '1',
        cardName: 'Lightning Bolt',
        playerName: 'Somebody',
        gameId: 'g-1',
        message: 'Somebody cast Lightning Bolt',
        bearer: 'eyJ.token',
        cellCredential: { bearer: 'x' },
      },
    });
    expect(msg).toEqual({ kind: 'card-public', seat: '1', card: 'Lightning Bolt' });
    const state = messages({
      type: 'GAME_STATE',
      protocolVersion: 1,
      payload: {
        status: 'ACTIVE',
        turnNumber: '3',
        activePlayerId: '0',
        players: [{ name: 'Somebody', hand: [] }],
        matchScore: { gameNumber: 1, gamesPerMatch: 3, winsBySeat: [0, 0], isMatchOver: false, extra: 'x' },
      },
    })[0];
    expect(Object.keys(state ?? {}).sort()).toEqual([
      'active',
      'activeSeat',
      'gameNumber',
      'gamesPerMatch',
      'gamesPlayed',
      'isMatchOver',
      'kind',
      'turnNumber',
      'winsBySeat',
    ]);
  });

  it('a state between games (sideboarding) is never an active game, even with the last turn still set', () => {
    // Real shape (the client's game view, as read by the reference tracker): while players sideboard,
    // status stays ACTIVE, turnNumber keeps game 1's last turn and the score may already name game 2.
    const [score] = messages({
      type: 'GAME_STATE',
      protocolVersion: 1,
      payload: {
        status: 'ACTIVE',
        sideboarding: true,
        turnNumber: '5',
        activePlayerId: '0',
        players: [{ name: 'Somebody', hand: [] }],
        matchScore: { gameNumber: 2, gamesPerMatch: 3, winsBySeat: [0, 1], isMatchOver: false },
      },
    });
    expect(score).toMatchObject({ kind: 'score', gameNumber: 2, active: false });
  });

  it('never reports hidden cards or cards moving into hidden zones', () => {
    const ev = (payload: object) => messages({ type: 'GAME_EVENT', protocolVersion: 1, payload });
    expect(
      ev({ type: 'CARD_ZONE_CHANGE', cardName: 'Hidden card', toZone: 'Battlefield', zoneOwnerIndex: '1' }),
    ).toEqual([]);
    expect(ev({ type: 'CARD_ZONE_CHANGE', cardName: 'Opt', toZone: 'Hand', zoneOwnerIndex: '1' })).toEqual(
      [],
    );
    // A card going into a library only says "this library was touched" — never which card.
    expect(ev({ type: 'CARD_ZONE_CHANGE', cardName: 'Opt', toZone: 'Library', zoneOwnerIndex: '1' })).toEqual(
      [{ kind: 'library-touched', seat: '1', reason: 'to-library', fromZone: null, cardIds: [] }],
    );
    expect(ev({ type: 'SPELL_CAST', cardName: 'Hidden card', playerIndex: '1' })).toEqual([]);
    expect(
      ev({ type: 'CARD_ZONE_CHANGE', cardName: 'Opt', toZone: 'Graveyard', zoneOwnerIndex: '1' }),
    ).toEqual([{ kind: 'card-public', seat: '1', card: 'Opt' }]);
  });

  it('disables tracking on an unsupported protocol version, silently ignores everything else', () => {
    expect(
      project({
        type: 'GAME_EVENT',
        protocolVersion: 2,
        payload: { type: 'GAME_STARTED', playerIndex: '0' },
      }),
    ).toEqual({
      kind: 'unsupported-protocol',
    });
    expect(project({ type: 'GAME_EVENT', payload: {} })).toEqual({ kind: 'unsupported-protocol' });
    for (const data of [
      '{"type":"PING"}',
      '{"type":"GAME_DELTA","patch":[]}',
      '{"type":"GAME_EVENT"',
      'garbage',
      42,
      null,
    ])
      expect(projectFrame(data)).toEqual({ kind: 'ignored' });
    expect(
      project({
        type: 'GAME_EVENT',
        protocolVersion: 1,
        payload: { type: 'GAME_STARTED', playerIndex: 'admin' },
      }),
    ).toEqual({ kind: 'ignored' });
    expect(
      project({ type: 'GAME_STATE', protocolVersion: 1, payload: { matchScore: { gameNumber: -1 } } }),
    ).toEqual({ kind: 'ignored' });
  });

  it('accepts frames whose keys come in any order', () => {
    const reordered =
      '{"protocolVersion":1,"payload":{"playerIndex":"0","type":"GAME_STARTED"},"type":"GAME_EVENT"}';
    expect(projectFrame(reordered)).toEqual({
      kind: 'messages',
      messages: [{ kind: 'game-started', firstSeat: '0' }],
    });
  });

  describe('own cards (ADR-0016)', () => {
    const card = (id: number, name: string, ownerId: string, extra: object = {}) => ({
      id,
      name,
      ownerId,
      controllerId: ownerId,
      oracleText: 'secret text',
      ...extra,
    });
    const state = (players: object[], stack: object[] = []) =>
      messages({ type: 'GAME_STATE', protocolVersion: 1, payload: { players, stack } });

    it('projects only a hand sent in full, with ids, names and zones only', () => {
      const out = state(
        [
          {
            id: '0',
            name: 'Me',
            librarySize: 50,
            handSize: 2,
            hand: [card(1, 'Shock', '0'), card(2, 'Mountain', '0')],
            battlefield: [
              card(3, 'Mountain', '0'),
              card(70, 'Goblin Guide', '1'),
              card(4, 'Goblin Token', '0', { isToken: true }),
            ],
            graveyard: [card(5, 'Lava Spike', '0')],
            exile: [],
          },
          {
            id: '1',
            name: 'Opponent',
            librarySize: 50,
            handSize: 2,
            hand: [
              { name: 'Hidden card', faceDown: true },
              { name: 'Hidden card', faceDown: true },
            ],
            battlefield: [card(6, 'Rift Bolt', '0')],
            graveyard: [],
            exile: [card(7, 'Chain Lightning', '0')],
          },
        ],
        [card(8, 'Lightning Bolt', '0')],
      );
      // Each seat's in-game name (ADR-0063): device only, to tell the opponent among the participants.
      expect(out.find((m) => m.kind === 'seat-names')).toEqual({
        kind: 'seat-names',
        names: [
          { seat: '0', name: 'Me' },
          { seat: '1', name: 'Opponent' },
        ],
      });
      expect(out.filter((m) => m.kind !== 'own-cards' && m.kind !== 'seat-names')).toEqual([
        {
          kind: 'board',
          seat: '0',
          cards: ['Mountain', 'Lava Spike', 'Rift Bolt', 'Chain Lightning', 'Lightning Bolt'],
          ids: [3, 5, 6, 7, 8],
        },
        { kind: 'board', seat: '1', cards: ['Goblin Guide'], ids: [70] },
      ]);
      expect(out.filter((m) => m.kind === 'own-cards')).toEqual([
        {
          kind: 'own-cards',
          seat: '0',
          librarySize: 50,
          handSize: 2,
          complete: true,
          cards: [
            { id: 1, name: 'Shock', zone: 'hand' },
            { id: 2, name: 'Mountain', zone: 'hand' },
            { id: 3, name: 'Mountain', zone: 'battlefield' },
            { id: 5, name: 'Lava Spike', zone: 'graveyard' },
            { id: 6, name: 'Rift Bolt', zone: 'battlefield' },
            { id: 7, name: 'Chain Lightning', zone: 'exile' },
            { id: 8, name: 'Lightning Bolt', zone: 'stack' },
          ],
        },
      ]);
      // In-game names appear only in the seat-names message (ADR-0063); hidden cards never do.
      expect(JSON.stringify(out.filter((m) => m.kind !== 'seat-names'))).not.toMatch(
        /secret|Opponent|Me"|Hidden/,
      );
      expect(JSON.stringify(out)).not.toMatch(/secret|Hidden/);
    });

    it('never projects a hand that is hidden, partial or malformed', () => {
      const hidden = { name: 'Hidden card', faceDown: true };
      for (const hand of [[hidden], [card(1, 'Shock', '0'), hidden], [card(1, 'Shock', '0')]])
        expect(state([{ id: '0', librarySize: 50, handSize: 2, hand }])).toEqual([]);
      expect(state([{ id: 'x', librarySize: 1, handSize: 0, hand: [] }])).toEqual([]);
      expect(state([{ id: '0', librarySize: 9999, handSize: 0, hand: [] }])).toEqual([]);
      expect(state([{ id: '0', librarySize: 1, handSize: 1, hand: [card(1.5, 'Shock', '0')] }])).toEqual([]);
    });

    it('marks own face-down or unnamed cards outside the hand as incomplete', () => {
      const [msg] = state([
        {
          id: '0',
          librarySize: 50,
          handSize: 0,
          hand: [],
          battlefield: [card(3, 'Hidden card', '0', { faceDown: true })],
        },
      ]);
      expect(msg).toMatchObject({ kind: 'own-cards', complete: false, cards: [] });
    });

    it('flags library touches and reveals without names, and kept hands', () => {
      const ev = (payload: object) => messages({ type: 'GAME_EVENT', protocolVersion: 1, payload });
      expect(
        ev({
          type: 'CARD_ZONE_CHANGE',
          cardName: 'Shock',
          cardId: 4,
          fromZone: 'Hand',
          toZone: 'Library',
          zoneOwnerIndex: '0',
        }),
      ).toEqual([
        { kind: 'library-touched', seat: '0', reason: 'to-library', fromZone: 'Hand', cardIds: [4] },
      ]);
      expect(
        ev({
          type: 'CARD_REVEALED',
          cardName: 'Mountain',
          cardIds: [9, 'x', -1],
          playerIndex: '0',
          ownerEcho: '1',
        }),
      ).toEqual([
        { kind: 'library-touched', seat: '0', reason: 'revealed', fromZone: null, cardIds: [9] },
        { kind: 'library-touched', seat: '1', reason: 'revealed', fromZone: null, cardIds: [9] },
        { kind: 'card-public', seat: '0', card: 'Mountain', revealed: true },
      ]);
      expect(ev({ type: 'CARD_REVEALED', cardId: 3, playerIndex: 'me' })).toEqual([]);
      // The kept hand size is a number (deck deep dive, ADR-0058); a player name never crosses.
      expect(ev({ type: 'HAND_KEPT', playerIndex: '1', amount: 7, playerName: 'Someone' })).toEqual([
        { kind: 'hand-kept', seat: '1', handSize: 7 },
      ]);
      expect(ev({ type: 'HAND_KEPT', playerIndex: 9 })).toEqual([]);
      expect(ev({ type: 'CARD_ZONE_CHANGE', toZone: 'Library', zoneOwnerIndex: 'x' })).toEqual([]);
    });

    it('names the cards a player revealed (hand, library, to hand), as theirs, bounded', () => {
      const ev = (payload: object) => messages({ type: 'GAME_EVENT', protocolVersion: 1, payload });
      // Duress / a reveal effect: the opponent (seat 1) reveals their hand to the viewer.
      expect(
        ev({
          type: 'CARD_REVEALED',
          cardNames: ['Snuff Out', 'Counterspell', 'Snuff Out', 'Hidden card', 7],
          cardIds: [41, 42, 43],
          toZone: 'Hand',
          playerIndex: '1',
          playerName: 'Someone',
          message: 'Someone revealed 3 cards from hand',
        }),
      ).toEqual([
        { kind: 'library-touched', seat: '1', reason: 'revealed', fromZone: null, cardIds: [41, 42, 43] },
        { kind: 'card-public', seat: '1', card: 'Snuff Out', revealed: true },
        { kind: 'card-public', seat: '1', card: 'Counterspell', revealed: true },
      ]);
      // Revealed on its way to a hand: named, and the library's order is untouched.
      expect(
        ev({ type: 'CARD_REVEALED_TO_HAND', cardName: 'Faerie Seer', cardId: 5, playerIndex: '1' }),
      ).toEqual([{ kind: 'card-public', seat: '1', card: 'Faerie Seer', revealed: true, id: 5 }]);
      // An echo (not announced again by the client) still names the revealing player's cards; the
      // tracker drops the viewer's own (ADR-0032).
      expect(
        ev({
          type: 'CARD_REVEALED',
          cardNames: ['Lightning Bolt'],
          cardIds: [8],
          playerIndex: '0',
          ownerEcho: true,
        }),
      ).toEqual([
        { kind: 'library-touched', seat: '0', reason: 'revealed', fromZone: null, cardIds: [8] },
        { kind: 'card-public', seat: '0', card: 'Lightning Bolt', revealed: true, id: 8 },
      ]);
      // No seat, no names.
      expect(ev({ type: 'CARD_REVEALED_TO_HAND', cardName: 'Faerie Seer' })).toEqual([]);
      // A big reveal stays within one bridge envelope.
      const many = ev({
        type: 'CARD_REVEALED',
        cardNames: Array.from({ length: 40 }, (_, i) => `Card ${i}`),
        cardIds: Array.from({ length: 40 }, (_, i) => i),
        playerIndex: '1',
      });
      expect(many.filter((m) => m.kind === 'card-public')).toHaveLength(15);
      expect(
        BridgeEnvelopeSchema.safeParse({
          source: BRIDGE_SOURCE,
          version: 1,
          kind: 'messages',
          messages: many,
        }).success,
      ).toBe(true);
    });

    it('produces bridge-valid envelopes for the whole recorded game', () => {
      for (const frame of oddsFixture.frames) {
        const p = project(frame);
        if (p.kind !== 'messages') continue;
        const envelope = { source: BRIDGE_SOURCE, version: 1, kind: 'messages', messages: p.messages };
        expect(BridgeEnvelopeSchema.parse(envelope)).toEqual(envelope);
      }
    });
  });
});

describe('deck-library bridge message (ADR-0022, privacy contract)', () => {
  const deck = {
    id: 'es-1',
    name: 'Izzet Prowess',
    format: 'modern',
    folder: null,
    mainboard: [{ name: 'Lightning Bolt', count: 4 }],
    sideboard: [],
  };
  const envelope = (decks: unknown[], extra: object = {}) => ({
    source: BRIDGE_SOURCE,
    version: 1,
    kind: 'deck-library',
    decks,
    ...extra,
  });

  it('accepts the viewer’s decks: client id, title, format, folder, card names and counts', () => {
    const ok = envelope([deck, { ...deck, id: 'es-2', folder: 'Tournament' }]);
    expect(BridgeEnvelopeSchema.parse(ok)).toEqual(ok);
  });

  it('refuses owners, user ids, tokens, timestamps, unknown formats and oversize content', () => {
    for (const bad of [
      envelope([{ ...deck, ownerId: 'u-1' }]),
      envelope([{ ...deck, updatedAt: '2026-12-14T10:00:00Z' }]),
      envelope([deck], { token: 'secret' }),
      envelope([{ ...deck, format: 'Modern' }]),
      envelope([{ ...deck, mainboard: [] }]),
      envelope([{ ...deck, mainboard: [{ name: 'Lightning Bolt', count: 4, foil: true }] }]),
      envelope([{ ...deck, name: 'x'.repeat(121) }]),
      envelope([{ ...deck, folder: 'x'.repeat(81) }]),
      envelope(Array.from({ length: 201 }, (_, i) => ({ ...deck, id: `es-${i}` }))),
    ])
      expect(BridgeEnvelopeSchema.safeParse(bad).success).toBe(false);
  });
});

describe('non-card objects: tokens, copies, emblems are never a player’s cards', () => {
  const event = (payload: object) => ({ type: 'GAME_EVENT', protocolVersion: 1, payload });
  const state = (opponent: object, stack: object[] = []) => ({
    type: 'GAME_STATE',
    protocolVersion: 1,
    payload: { players: [{ id: '0' }, { id: '1', ...opponent }], stack },
  });
  /** One socket: every frame shares the same memory, as in the tap. */
  const socket = () => {
    const memory: NonCardObjects = new Set();
    return (...frames: object[]) =>
      frames.flatMap((f) => {
        const p = projectFrame(JSON.stringify(f), memory);
        return p.kind === 'messages' ? p.messages.filter((m) => m.kind === 'card-public') : [];
      });
  };
  const moved = (cardId: number, cardName: string, fromZone: string, toZone: string) =>
    event({ type: 'CARD_ZONE_CHANGE', cardName, cardId, fromZone, toZone, zoneOwnerIndex: '1' });

  it('reports Thraben Inspector and Battlefield Forge, never the Clue it made (regression)', () => {
    const project = socket();
    const out = project(
      event({ type: 'LAND_PLAYED', cardName: 'Battlefield Forge', cardId: 20, playerIndex: '1' }),
      event({ type: 'SPELL_CAST', cardName: 'Thraben Inspector', cardId: 21, playerIndex: '1' }),
      moved(21, 'Thraben Inspector', 'Stack', 'Battlefield'),
      event({ type: 'TOKEN_CREATED', cardName: 'Clue Token', cardId: 30, playerIndex: '1' }),
      state({
        battlefield: [
          { id: 21, name: 'Thraben Inspector', ownerId: '1', types: ['Creature'] },
          { id: 30, name: 'Clue', ownerId: '1', isToken: true, types: ['Artifact'], subtypes: ['Clue'] },
        ],
      }),
      // The Clue is sacrificed: its trip to the graveyard names it like any card.
      moved(30, 'Clue', 'Battlefield', 'Graveyard'),
    );
    expect(out.map((m) => m.card)).toEqual(['Battlefield Forge', 'Thraben Inspector', 'Thraben Inspector']);
  });

  it('knows a token by the id a full state flagged, even when its name is a real card’s', () => {
    const project = socket();
    project(
      state({
        battlefield: [
          { id: 40, name: 'Thraben Inspector', ownerId: '1', isToken: true, isCopyOfRealCard: true },
        ],
        commandZone: [{ id: 41, name: 'Chandra', ownerId: '1', types: ['Emblem'] }],
      }),
      state({}, [{ id: 42, name: 'Lightning Bolt', ownerId: '1', isCopyOfRealCard: true }]),
    );
    expect(project(moved(40, 'Thraben Inspector', 'Battlefield', 'Exile'))).toEqual([]);
    expect(project(moved(41, 'Chandra', 'Command', 'Exile'))).toEqual([]);
    expect(project(moved(42, 'Lightning Bolt', 'Stack', 'Graveyard'))).toEqual([]);
    // The real card with the same name is still reported.
    expect(project(moved(21, 'Thraben Inspector', 'Battlefield', 'Graveyard'))).toHaveLength(1);
  });

  it('drops tokens no full state described yet: by their flags, types or token name', () => {
    const project = socket();
    const goblin = { type: 'CARD_ZONE_CHANGE', cardName: 'Goblin', cardId: 50, toZone: 'Battlefield' };
    expect(
      project(
        // Created and sacrificed before any full state: only its name tells.
        moved(51, 'Treasure Token', 'Battlefield', 'Graveyard'),
        moved(52, 'food token', 'Battlefield', 'Exile'),
        event({ ...goblin, zoneOwnerIndex: '1', fromZone: 'Hand', isToken: true }),
        event({
          type: 'SPELL_CAST',
          cardName: 'Lightning Bolt',
          cardId: 53,
          playerIndex: '1',
          isCopyOfRealCard: true,
        }),
        event({ type: 'SPELL_CAST', cardName: 'Blood Token', playerIndex: '1' }),
        event({ ...goblin, zoneOwnerIndex: '1', fromZone: 'Hand', types: ['Dungeon'] }),
      ),
    ).toEqual([]);
  });

  it('never lists a revealed token name, keeps the revealed cards', () => {
    const out = socket()(
      event({
        type: 'CARD_REVEALED',
        playerIndex: '1',
        cardNames: ['Clue Token', 'Counterspell'],
        cardIds: [1, 2],
      }),
    );
    expect(out).toEqual([{ kind: 'card-public', seat: '1', card: 'Counterspell', revealed: true, id: 2 }]);
  });

  it('forgets the previous game’s tokens when a new game starts (ids are per game)', () => {
    const project = socket();
    project(state({ battlefield: [{ id: 60, name: 'Clue', ownerId: '1', isToken: true }] }));
    expect(project(moved(60, 'Shock', 'Hand', 'Stack'))).toEqual([]);
    project(event({ type: 'GAME_STARTED', playerIndex: '0' }));
    expect(project(moved(60, 'Shock', 'Hand', 'Stack'))).toEqual([
      { kind: 'card-public', seat: '1', card: 'Shock', id: 60 },
    ]);
  });

  it('remembers TOKEN_CREATED ids however sent, and ignores malformed ones', () => {
    const project = socket();
    project(
      event({ type: 'TOKEN_CREATED', cardIds: [70, 71, 'x', -1] }),
      event({ type: 'TOKEN_CREATED', cardId: 'nope' }),
    );
    expect(project(moved(70, 'Soldier', 'Battlefield', 'Graveyard'))).toEqual([]);
    expect(project(moved(71, 'Soldier', 'Battlefield', 'Graveyard'))).toEqual([]);
    expect(project(moved(72, 'Shock', 'Hand', 'Stack'))).toHaveLength(1);
  });

  it('keeps a bounded memory: a full one starts over, the next full state re-teaches it', () => {
    const memory: NonCardObjects = new Set();
    const created = (cardIds: number[]) =>
      projectFrame(JSON.stringify(event({ type: 'TOKEN_CREATED', cardIds })), memory);
    for (let id = 0; id < 2000; id += 20) created(Array.from({ length: 20 }, (_, i) => id + i));
    expect(memory.size).toBe(2000);
    created([5000]);
    expect([...memory]).toEqual([5000]);
  });

  it('never counts the viewer’s own tokens, emblems or token-named objects as deck cards', () => {
    const [own] = messages({
      type: 'GAME_STATE',
      protocolVersion: 1,
      payload: {
        players: [
          {
            id: '0',
            librarySize: 40,
            handSize: 1,
            hand: [{ id: 1, name: 'Thraben Inspector', ownerId: '0' }],
            battlefield: [
              { id: 2, name: 'Battlefield Forge', ownerId: '0', types: ['Land'] },
              { id: 3, name: 'Clue Token', ownerId: '0' },
              { id: 4, name: 'Clue', ownerId: '0', types: ['Artifact', 'Token'] },
            ],
            commandZone: [{ id: 5, name: 'Emblem', ownerId: '0', types: ['emblem'] }],
          },
        ],
      },
    });
    expect(own).toMatchObject({
      kind: 'own-cards',
      complete: true,
      cards: [
        { id: 1, name: 'Thraben Inspector', zone: 'hand' },
        { id: 2, name: 'Battlefield Forge', zone: 'battlefield' },
      ],
    });
  });
});
