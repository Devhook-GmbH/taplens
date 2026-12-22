import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BridgeEnvelopeSchema } from '@taplens/shared/endstep/bridge';
import { describe, expect, it, vi } from 'vitest';
import { ACTED_EVERY_MS, installWebSocketTap, type TapWindow } from './websocket-tap';

const fixture = JSON.parse(
  readFileSync(resolve('../../packages/shared/src/endstep/fixtures/game-stream-bo3.json'), 'utf8'),
) as { frames: unknown[] };

/** Minimal stand-in for the browser WebSocket: records listeners, lets tests deliver frames. */
class FakeSocket extends EventTarget {
  static instances: FakeSocket[] = [];
  readonly sent: unknown[] = [];
  constructor(
    readonly url: string,
    readonly protocols?: string | string[],
  ) {
    super();
    FakeSocket.instances.push(this);
  }
  send(data: unknown) {
    this.sent.push(data);
  }
  deliver(data: unknown) {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }
}

const setup = () => {
  FakeSocket.instances = [];
  const posted: Array<{ message: unknown; origin: string }> = [];
  const win: TapWindow = {
    WebSocket: FakeSocket as unknown as typeof WebSocket,
    postMessage: (message, origin) => posted.push({ message, origin }),
    location: { origin: 'https://endstep.cc' },
  };
  installWebSocketTap(win);
  const open = (url: string) => new win.WebSocket(url) as unknown as FakeSocket;
  return { win, posted, open };
};

describe('installWebSocketTap (MAIN world, passive)', () => {
  it('creates every socket with the native constructor, arguments untouched', () => {
    const { open } = setup();
    const socket = open('wss://endstep.cc/ws?mv=1&cap=reauth');
    expect(socket).toBeInstanceOf(FakeSocket);
    expect(socket.url).toBe('wss://endstep.cc/ws?mv=1&cap=reauth');
    socket.send('{"type":"PING"}');
    expect(socket.sent).toEqual(['{"type":"PING"}']); // nothing intercepted on the way out
  });

  it('never listens to auth, lobby or profile sockets', () => {
    const { open, posted } = setup();
    const auth = open('wss://endstep.cc/ws?mv=1&cap=reauth');
    const spy = vi.spyOn(auth, 'addEventListener');
    auth.deliver(JSON.stringify({ type: 'REAUTH_OK', payload: { cellCredential: { bearer: 'secret' } } }));
    auth.deliver(JSON.stringify(fixture.frames[0]));
    expect(spy).not.toHaveBeenCalled();
    expect(posted).toEqual([]);
  });

  it('never posts a token as a card: the socket remembers what its full states flagged (regression)', () => {
    const { open, posted } = setup();
    const game = open('wss://c1.endstep.cc/play/forge-b-m-1/ws');
    const event = (payload: object) => JSON.stringify({ type: 'GAME_EVENT', protocolVersion: 1, payload });
    game.deliver(event({ type: 'LAND_PLAYED', cardName: 'Battlefield Forge', cardId: 20, playerIndex: '1' }));
    game.deliver(event({ type: 'SPELL_CAST', cardName: 'Thraben Inspector', cardId: 21, playerIndex: '1' }));
    game.deliver(
      JSON.stringify({
        type: 'GAME_STATE',
        protocolVersion: 1,
        payload: {
          players: [
            { id: '0' },
            { id: '1', battlefield: [{ id: 30, name: 'Clue', ownerId: '1', isToken: true }] },
          ],
        },
      }),
    );
    for (const cardName of ['Clue', 'Clue Token'])
      game.deliver(
        event({
          type: 'CARD_ZONE_CHANGE',
          cardName,
          cardId: 30,
          fromZone: 'Battlefield',
          toZone: 'Graveyard',
          zoneOwnerIndex: '1',
        }),
      );
    const cards = posted.flatMap(({ message }) =>
      ((message as { messages?: { kind: string; card?: string }[] }).messages ?? [])
        .filter((m) => m.kind === 'card-public')
        .map((m) => m.card),
    );
    expect(cards).toEqual(['Battlefield Forge', 'Thraben Inspector']);
  });

  it('posts only allow-listed public facts from the game socket, to the page’s own origin', () => {
    const { open, posted } = setup();
    const game = open('wss://c1.endstep.cc/play/forge-b-m-1/ws');
    for (const frame of fixture.frames) game.deliver(JSON.stringify(frame));
    game.deliver(JSON.stringify({ type: 'REAUTH_OK', protocolVersion: 1, payload: { bearer: 'secret' } }));
    game.deliver('{"type":"PONG"}');
    expect(posted.length).toBeGreaterThan(5);
    for (const { message, origin } of posted) {
      expect(origin).toBe('https://endstep.cc');
      expect(BridgeEnvelopeSchema.safeParse(message).success).toBe(true);
    }
    expect(JSON.stringify(posted)).not.toMatch(/bearer|secret|ticket|matchId|gameId|Hidden card/);
  });

  describe('reconnects (ADR-0031)', () => {
    const event = (payload: object, sequenceNumber: number) => ({
      type: 'GAME_EVENT',
      protocolVersion: 1,
      payload: { ...payload, sequenceNumber },
    });
    const cast = (cardName: string, seq: number) =>
      event({ type: 'SPELL_CAST', playerIndex: '1', cardName }, seq);
    const cardsPosted = (posted: Array<{ message: unknown }>) =>
      posted.flatMap(({ message }) =>
        ((message as { messages?: { kind: string; card?: string }[] }).messages ?? [])
          .filter((m) => m.kind === 'card-public')
          .map((m) => m.card),
      );

    it('a reconnected socket of the same match posts only what the first one had not', () => {
      const { open, posted } = setup();
      const first = open('wss://c1.endstep.cc/play/match-1/ws');
      first.deliver(JSON.stringify(cast('Ponder', 1)));
      first.deliver(JSON.stringify(cast('Brainstorm', 2)));
      const second = open('wss://c2.endstep.cc/play/match-1/ws');
      second.deliver(
        JSON.stringify({
          type: 'ATTACH',
          payload: { frames: [cast('Ponder', 1), cast('Brainstorm', 2), cast('Preordain', 3)] },
        }),
      );
      expect(cardsPosted(posted)).toEqual(['Ponder', 'Brainstorm', 'Preordain']);
      // Another match keeps its own numbering.
      open('wss://c1.endstep.cc/play/match-2/ws').deliver(JSON.stringify(cast('Ponder', 1)));
      expect(cardsPosted(posted)).toEqual(['Ponder', 'Brainstorm', 'Preordain', 'Ponder']);
    });

    it('posts a long replay in bridge-valid envelopes of at most 20 messages', () => {
      const { open, posted } = setup();
      const frames = Array.from({ length: 47 }, (_, i) => cast(`Card ${i}`, i + 1));
      open('wss://c1.endstep.cc/play/match-3/ws').deliver(
        JSON.stringify({ type: 'ATTACH', payload: { frames } }),
      );
      expect(posted.map(({ message }) => (message as { messages: unknown[] }).messages.length)).toEqual([
        20, 20, 7,
      ]);
      for (const { message } of posted) expect(BridgeEnvelopeSchema.safeParse(message).success).toBe(true);
      expect(cardsPosted(posted)).toHaveLength(47);
    });
  });

  it('does not alter the frames the page receives', () => {
    const { open } = setup();
    const game = open('wss://c1.endstep.cc/play/x/ws');
    const seen: unknown[] = [];
    game.addEventListener('message', (e) => seen.push((e as MessageEvent).data));
    const frame = JSON.stringify(fixture.frames[0]);
    game.deliver(frame);
    expect(seen).toEqual([frame]);
  });

  it('reads only the viewer’s sideboarding answer on the way out, after sending it untouched', () => {
    const { open, posted } = setup();
    const game = open('wss://c1.endstep.cc/play/x/ws');
    const submit = JSON.stringify({
      type: 'GAME_ACTION',
      payload: { matchId: 'secret-match', type: 'SIDEBOARD_SUBMIT', orderedCards: [0, 2, 3] },
    });
    const cast = JSON.stringify({ type: 'GAME_ACTION', payload: { type: 'CAST_SPELL', cardId: 4 } });
    game.send(cast);
    game.send(submit);
    game.send(new ArrayBuffer(4));
    expect(game.sent).toEqual([cast, submit, expect.any(ArrayBuffer)]);
    expect(posted.map((p) => p.message)).toEqual([
      // The cast says only that this page plays (ADR-0060); the answer comes within ACTED_EVERY_MS.
      { source: 'taplens:endstep-tap', version: 1, kind: 'messages', messages: [{ kind: 'viewer-acted' }] },
      {
        source: 'taplens:endstep-tap',
        version: 1,
        kind: 'messages',
        messages: [{ kind: 'sideboard-submitted', kept: [0, 2, 3] }],
      },
    ]);
    for (const p of posted) expect(BridgeEnvelopeSchema.safeParse(p.message).success).toBe(true);
    expect(JSON.stringify(posted)).not.toContain('secret-match');
  });

  it('reads the sideboarding answer the client sends on its main socket, and nothing else of it', () => {
    // Regression (live Bo3, 2026-12-18): game 2 kept game 1's list. The client never sends
    // SIDEBOARD_SUBMIT on the game socket, only on its main one (bundle read 2026-12-18).
    const { open, posted } = setup();
    const main = open('wss://endstep.cc/ws?mv=1&cap=reauth');
    const listen = vi.spyOn(main, 'addEventListener');
    const chat = JSON.stringify({ type: 'CHAT_SEND', payload: { text: 'secret words' } });
    const submit = JSON.stringify({
      type: 'GAME_ACTION',
      payload: {
        type: 'SIDEBOARD_SUBMIT',
        orderedCards: [0, 1, 5],
        promptVersion: 3,
        matchId: 'secret-match',
      },
    });
    main.send(chat);
    main.send(submit);
    main.deliver(JSON.stringify(fixture.frames[0]));
    expect(main.sent).toEqual([chat, submit]);
    expect(listen).not.toHaveBeenCalled();
    expect(posted.map((p) => p.message)).toEqual([
      {
        source: 'taplens:endstep-tap',
        version: 1,
        kind: 'messages',
        messages: [{ kind: 'sideboard-submitted', kept: [0, 1, 5] }, { kind: 'viewer-acted' }],
      },
    ]);
    expect(JSON.stringify(posted)).not.toMatch(/secret/);
  });

  it('says that this page plays the match on any game action, at most every ACTED_EVERY_MS (ADR-0060)', () => {
    vi.useFakeTimers({ now: new Date('2026-12-22T20:00:00.000Z') });
    try {
      const { open, posted } = setup();
      const main = open('wss://endstep.cc/ws?mv=1&cap=reauth');
      const game = open('wss://c1.endstep.cc/play/x/ws');
      const keep = '{"type":"GAME_ACTION","payload":{"matchId":"secret-match","type":"KEEP_HAND"}}';
      const pass = '{"payload":{"type":"PASS_PRIORITY","matchId":"secret-match"},"type":"GAME_ACTION"}';
      main.send('{"type":"CHAT_SEND","payload":{"text":"GAME_ACTION"}}'); // only a frame of that type counts
      main.send('{"type":"PING"}');
      game.send(keep);
      game.send(pass); // within the interval: nothing more
      vi.advanceTimersByTime(ACTED_EVERY_MS);
      main.send(pass); // the key order of the client does not matter
      game.send(`{"type":"GAME_ACTION","payload":"${'x'.repeat(20_001)}"}`); // oversized: never read
      expect(game.sent).toHaveLength(3);
      const acted = {
        source: 'taplens:endstep-tap',
        version: 1,
        kind: 'messages',
        messages: [{ kind: 'viewer-acted' }],
      };
      expect(posted.map((p) => p.message)).toEqual([acted, acted]);
      expect(BridgeEnvelopeSchema.safeParse(acted).success).toBe(true);
      expect(JSON.stringify(posted)).not.toMatch(/secret|KEEP|PASS/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets a failing send throw as it would without the tap, and reads nothing then', () => {
    const { open, posted } = setup();
    const game = open('wss://c1.endstep.cc/play/x/ws');
    Object.getPrototypeOf(game).send.call(game, 'warm-up');
    const failing = Object.assign(Object.create(Object.getPrototypeOf(game)), game) as FakeSocket;
    expect(() =>
      game.send.call(
        Object.assign(failing, {
          sent: {
            push: () => {
              throw new Error('InvalidStateError');
            },
          },
        }),
        '{"type":"GAME_ACTION","payload":{"type":"DECLINE"}}',
      ),
    ).toThrow('InvalidStateError');
    expect(posted).toEqual([]);
  });

  it('on an unsupported protocol version: one silent notice, then the listener is gone', () => {
    const { open, posted } = setup();
    const game = open('wss://c1.endstep.cc/play/x/ws');
    const remove = vi.spyOn(game, 'removeEventListener');
    const error = vi.spyOn(console, 'error');
    const warn = vi.spyOn(console, 'warn');
    game.deliver(
      JSON.stringify({
        type: 'GAME_EVENT',
        protocolVersion: 2,
        payload: { type: 'GAME_STARTED', playerIndex: '0' },
      }),
    );
    game.deliver(JSON.stringify(fixture.frames[0]));
    expect(posted.map((p) => (p.message as { kind: string }).kind)).toEqual(['unsupported-protocol']);
    expect(remove).toHaveBeenCalledWith('message', expect.any(Function));
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    // Game sockets opened afterwards are not listened to either.
    const next = open('wss://c1.endstep.cc/play/y/ws');
    next.deliver(JSON.stringify(fixture.frames[0]));
    expect(posted).toHaveLength(1);
  });

  it('never throws into the page, even if posting fails or the URL is odd', () => {
    FakeSocket.instances = [];
    const win: TapWindow = {
      WebSocket: FakeSocket as unknown as typeof WebSocket,
      postMessage: () => {
        throw new Error('window closed');
      },
      location: { origin: 'https://endstep.cc' },
    };
    installWebSocketTap(win);
    const odd = {
      toString: () => {
        throw new Error('bad url');
      },
    };
    expect(() => new win.WebSocket(odd as unknown as string)).not.toThrow();
    const game = new win.WebSocket('wss://c1.endstep.cc/play/x/ws') as unknown as FakeSocket;
    expect(() => game.deliver(JSON.stringify(fixture.frames[0]))).not.toThrow();
  });
});
