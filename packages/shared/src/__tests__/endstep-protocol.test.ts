import { describe, expect, it } from 'vitest';
import { BRIDGE_SOURCE, BridgeEnvelopeSchema } from '../endstep/bridge.ts';
import fixture from '../endstep/fixtures/game-stream-bo3.json' with { type: 'json' };
import { isGameSocketUrl, type PublicGameMessage, projectFrame } from '../endstep/protocol.ts';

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
      'isMatchOver',
      'kind',
      'turnNumber',
      'winsBySeat',
    ]);
  });

  it('never reports hidden cards or cards moving into hidden zones', () => {
    const ev = (payload: object) => messages({ type: 'GAME_EVENT', protocolVersion: 1, payload });
    expect(
      ev({ type: 'CARD_ZONE_CHANGE', cardName: 'Hidden card', toZone: 'Battlefield', zoneOwnerIndex: '1' }),
    ).toEqual([]);
    expect(ev({ type: 'CARD_ZONE_CHANGE', cardName: 'Opt', toZone: 'Hand', zoneOwnerIndex: '1' })).toEqual(
      [],
    );
    expect(ev({ type: 'CARD_ZONE_CHANGE', cardName: 'Opt', toZone: 'Library', zoneOwnerIndex: '1' })).toEqual(
      [],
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
});
