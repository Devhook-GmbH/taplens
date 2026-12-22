import { describe, expect, it } from 'vitest';
import { BRIDGE_SOURCE, BridgeEnvelopeSchema } from '../endstep/bridge.ts';
import { API_CONTRACT } from '../endstep/contract.ts';
import { projectDeckLibrary } from '../endstep/deck-library-projection.ts';
import { projectMatchDetails } from '../endstep/match-details-projection.ts';
import {
  isViewerAction,
  type PublicGameMessage,
  projectFrame,
  projectOutgoingFrame,
} from '../endstep/protocol.ts';

const messages = (frame: unknown): PublicGameMessage[] => {
  const p = projectFrame(JSON.stringify(frame));
  return p.kind === 'messages' ? [...p.messages] : [];
};
const envelope = (list: readonly PublicGameMessage[]) => ({
  source: BRIDGE_SOURCE,
  version: 1,
  kind: 'messages',
  messages: list,
});

const MAIN = ['Thoughtcast', 'Thoughtcast', 'Galvanic Blast', 'Galvanic Blast', 'Myr Enforcer', 'Island'];
const SIDE = ['Pyroblast', 'Pyroblast', 'Duress'];
const prompt = (extra: Record<string, unknown> = {}) => ({
  type: 'CHOOSE_CARDS',
  contextType: 'sideboard',
  cardOptions: [...MAIN, ...SIDE].map((name, i) => ({ id: 100 + i, name, oracleText: 'secret' })),
  min: MAIN.length,
  max: MAIN.length,
  sideboardState: { mainCount: MAIN.length, mode: 'SIDEBOARD', self: 'EDITING', opponent: 'EDITING' },
  ...extra,
});

describe('match format from the client (Premodern and every format, ADR-0025)', () => {
  it('reads formatId from a match status frame, which carries no protocol version', () => {
    expect(
      messages({ type: 'MATCH_STATUS', payload: { matchId: 'm', status: 'active', formatId: 'Premodern' } }),
    ).toEqual([{ kind: 'match-format', format: 'premodern' }]);
  });

  it('ignores the game kind ("constructed") and never disables tracking on a status frame', () => {
    const p = projectFrame(JSON.stringify({ type: 'MATCH_STATUS', payload: { format: 'constructed' } }));
    expect(p).toEqual({ kind: 'ignored' });
  });

  it('prefers formatId over format in a full state', () => {
    const [format] = messages({
      type: 'GAME_STATE',
      protocolVersion: 1,
      payload: { format: 'constructed', formatId: 'Pauper', players: [] },
    });
    expect(format).toEqual({ kind: 'match-format', format: 'pauper' });
  });
});

describe('sideboarding prompt (the viewer’s own deck between games)', () => {
  it('projects names in prompt order and the main-deck count from a full state', () => {
    const projected = messages({
      type: 'GAME_STATE',
      protocolVersion: 1,
      payload: { pendingAction: prompt() },
    });
    expect(projected).toEqual([
      { kind: 'sideboarding', options: [...MAIN, ...SIDE], mainCount: MAIN.length },
    ]);
    expect(BridgeEnvelopeSchema.safeParse(envelope(projected)).success).toBe(true);
    expect(JSON.stringify(projected)).not.toContain('secret');
  });

  it('reads the prompt from a delta, and parses no other delta', () => {
    expect(
      messages({ type: 'GAME_DELTA', protocolVersion: 1, payload: { baseSeq: 3, pendingAction: prompt() } }),
    ).toHaveLength(1);
    expect(
      projectFrame(
        JSON.stringify({ type: 'GAME_DELTA', protocolVersion: 1, payload: { patch: { players: [] } } }),
      ),
    ).toEqual({ kind: 'ignored' });
  });

  it('falls back to `min` without a main-deck count', () => {
    const [m] = messages({
      type: 'GAME_STATE',
      protocolVersion: 1,
      payload: { pendingAction: prompt({ sideboardState: { mode: 'SIDEBOARD' } }) },
    });
    expect(m).toMatchObject({ kind: 'sideboarding', mainCount: MAIN.length });
  });

  it('ignores a submitted prompt, a commander swap, hidden options and other prompts', () => {
    const state = (pendingAction: unknown) => ({
      type: 'GAME_STATE',
      protocolVersion: 1,
      payload: { pendingAction },
    });
    const none = (pendingAction: unknown) =>
      expect(messages(state(pendingAction)).filter((m) => m.kind === 'sideboarding')).toEqual([]);
    none(prompt({ sideboardState: { mainCount: 6, self: 'SUBMITTED' } }));
    none(prompt({ sideboardState: { mainCount: 6, mode: 'COMMANDER_SWAP' } }));
    none(prompt({ cardOptions: [{ id: 1, name: 'Hidden card' }] }));
    none(prompt({ cardOptions: [{ id: 1, name: 'Island', faceDown: true }] }));
    none(prompt({ contextType: 'discard' }));
    none({ type: 'PRIORITY' });
  });

  it('is not read while spectating', () => {
    const hidden = { id: 1, name: 'Hidden card', faceDown: true };
    const projected = messages({
      type: 'GAME_STATE',
      protocolVersion: 1,
      payload: {
        isSpectator: true,
        players: [
          { id: '0', handSize: 1, hand: [hidden] },
          { id: '1', handSize: 1, hand: [hidden] },
        ],
        pendingAction: prompt(),
      },
    });
    expect(projected.map((m) => m.kind)).toEqual(['spectator']);
  });

  it('rejects at the bridge a main-deck count beyond the options', () => {
    const forged = { kind: 'sideboarding', options: ['Island'], mainCount: 2 };
    expect(BridgeEnvelopeSchema.safeParse(envelope([forged as PublicGameMessage])).success).toBe(false);
  });
});

describe('projectOutgoingFrame (the viewer’s own sideboarding answer only)', () => {
  const action = (payload: Record<string, unknown>) =>
    JSON.stringify({ type: 'GAME_ACTION', payload: { matchId: 'secret-match', actionId: 'a1', ...payload } });

  it('reads the kept positions of a submit and a decline', () => {
    expect(projectOutgoingFrame(action({ type: 'SIDEBOARD_SUBMIT', orderedCards: [0, 1, 4, 6] }))).toEqual({
      kind: 'sideboard-submitted',
      kept: [0, 1, 4, 6],
    });
    expect(projectOutgoingFrame(action({ type: 'DECLINE' }))).toEqual({
      kind: 'sideboard-submitted',
      kept: null,
    });
  });

  it('ignores every other action and anything malformed', () => {
    for (const frame of [
      action({ type: 'PASS_PRIORITY' }),
      action({ type: 'CAST_SPELL', cardId: 4, note: 'DECLINE' }),
      action({ type: 'SIDEBOARD_SUBMIT', orderedCards: [0, 0] }),
      action({ type: 'SIDEBOARD_SUBMIT', orderedCards: [-1] }),
      action({ type: 'SIDEBOARD_SUBMIT', orderedCards: ['0'] }),
      action({ type: 'SIDEBOARD_SUBMIT' }),
      JSON.stringify({ type: 'CHAT', payload: { type: 'DECLINE' } }),
      '{"type":"GAME_ACTION","payload":{"type":"DECLINE"', // truncated
      `{"type":"GAME_ACTION","payload":{"type":"DECLINE","pad":"${'x'.repeat(20_001)}"}}`,
      new ArrayBuffer(8),
    ])
      expect(projectOutgoingFrame(frame)).toBeNull();
  });
});

describe('isViewerAction (this page plays the match, ADR-0060)', () => {
  it('is true for any game action frame of the viewer, whatever its key order', () => {
    expect(isViewerAction('{"type":"GAME_ACTION","payload":{"type":"KEEP_HAND"}}')).toBe(true);
    expect(isViewerAction('{"payload":{"type":"PASS_PRIORITY"},"type" : "GAME_ACTION"}')).toBe(true);
  });

  it('is false for anything else: other frames, binary, oversized, a mention in text', () => {
    expect(isViewerAction('{"type":"PING"}')).toBe(false);
    expect(isViewerAction('{"type":"CHAT_SEND","payload":{"text":"GAME_ACTION"}}')).toBe(false);
    expect(isViewerAction(new ArrayBuffer(8))).toBe(false);
    expect(isViewerAction(null)).toBe(false);
    expect(isViewerAction(`{"type":"GAME_ACTION","payload":"${'x'.repeat(20_001)}"}`)).toBe(false);
  });

  it('crosses the bridge as its kind alone; the tap announces itself the same way', () => {
    expect(BridgeEnvelopeSchema.safeParse(envelope([{ kind: 'viewer-acted' }])).success).toBe(true);
    const leaky = envelope([{ kind: 'viewer-acted', matchId: 'm' } as never]);
    expect(BridgeEnvelopeSchema.safeParse(leaky).success).toBe(false);
    const ready = { source: BRIDGE_SOURCE, version: 1, kind: 'tap-ready' };
    expect(BridgeEnvelopeSchema.safeParse(ready).success).toBe(true);
    expect(BridgeEnvelopeSchema.safeParse({ ...ready, tab: 2 }).success).toBe(false);
  });
});

describe('projectMatchDetails (match details response, allow-list)', () => {
  const details = {
    id: '00000000-0000-4000-8000-000000000001',
    lobbyId: 'lobby-1',
    format: 'constructed',
    formatId: 'Premodern',
    ranked: true,
    gamesPerMatch: 3,
    participants: [
      { username: 'me', userId: 'u1' },
      { username: 'them', userId: 'u2' },
    ],
    stateFingerprint: 'covers-the-opponent-hidden-hand',
    myDeck: ['Swords to Plowshares', 'Swords to Plowshares', 'Plains', 'Swords to Plowshares'],
  };

  it('keeps the format, the own main deck, the setup, and who plays (device only, ADR-0063)', () => {
    const projected = projectMatchDetails(details);
    expect(projected).toEqual([
      { kind: 'match-format', format: 'premodern' },
      {
        kind: 'own-decklist',
        mainboard: [
          { name: 'Swords to Plowshares', count: 3 },
          { name: 'Plains', count: 1 },
        ],
      },
      { kind: 'match-setup', gamesPerMatch: 3, ranked: true },
      {
        kind: 'match-identity',
        id: '00000000-0000-4000-8000-000000000001',
        participants: [
          { name: 'me', bot: false },
          { name: 'them', bot: false },
        ],
      },
      { kind: 'match-players', vsBot: false },
    ]);
    const text = JSON.stringify(projected);
    // Usernames and the match id now cross to the isolated script (ADR-0063); never user ids, the
    // lobby or the state fingerprint.
    for (const secret of ['u1', 'u2', 'lobby-1', 'covers-the-opponent']) expect(text).not.toContain(secret);
    expect(BridgeEnvelopeSchema.safeParse(envelope(projected)).success).toBe(true);
  });

  it('flags a practice match from the participants’ bot flags only (ADR-0060)', () => {
    const vsBot = projectMatchDetails({
      ...details,
      participants: [
        { username: 'viewer-name', userId: 'user-1', isBot: false },
        { username: 'Forge AI', userId: 'bot-7', isBot: true },
      ],
    });
    expect(vsBot.at(-1)).toEqual({ kind: 'match-players', vsBot: true });
    const text = JSON.stringify(vsBot);
    for (const secret of ['bot-7', 'user-1']) expect(text).not.toContain(secret);
    expect(BridgeEnvelopeSchema.safeParse(envelope(vsBot)).success).toBe(true);
    // Only a real `true` is a bot; a truthy string, a missing flag or a non-object is not.
    expect(projectMatchDetails({ participants: [{ isBot: 'true' }, { isBot: 1 }, null, 'bot'] })).toEqual([
      { kind: 'match-identity', participants: [] },
      { kind: 'match-players', vsBot: false },
    ]);
    // No usable participant list: nothing said either way.
    expect(projectMatchDetails({ participants: [] })).toEqual([{ kind: 'match-identity', participants: [] }]);
    expect(projectMatchDetails({ participants: Array(9).fill({ isBot: true }) })).toEqual([]);
    expect(projectMatchDetails({ participants: { isBot: true } })).toEqual([]);
  });

  it('reads whether the match is ranked as a boolean only, never the ratings (ADR-0062)', () => {
    const ranked = projectMatchDetails({ ranked: false, ratings: { me: 1520 }, rating: 1500 });
    expect(ranked).toEqual([{ kind: 'match-setup', ranked: false }]);
    expect(JSON.stringify(ranked)).not.toMatch(/15[02]0/);
    for (const value of ['true', 1, null]) expect(projectMatchDetails({ ranked: value })).toEqual([]);
    expect(BridgeEnvelopeSchema.safeParse(envelope([{ kind: 'match-setup', ranked: true }])).success).toBe(
      true,
    );
    const leaky = envelope([{ kind: 'match-setup', ranked: true, rating: 1500 } as never]);
    expect(BridgeEnvelopeSchema.safeParse(leaky).success).toBe(false);
  });

  it('refuses a players message with anything but the bot flag on the bridge', () => {
    const forged = envelope([{ kind: 'match-players', vsBot: true, username: 'them' } as never]);
    expect(BridgeEnvelopeSchema.safeParse(forged).success).toBe(false);
    expect(BridgeEnvelopeSchema.safeParse(envelope([{ kind: 'match-players' } as never])).success).toBe(
      false,
    );
  });

  it('yields nothing usable from unexpected shapes, and never throws', () => {
    expect(projectMatchDetails(null)).toEqual([]);
    expect(projectMatchDetails({ formatId: 'casual', myDeck: [1, 2] })).toEqual([]);
    expect(projectMatchDetails({ myDeck: [] })).toEqual([]);
    expect(projectMatchDetails({ myDeck: Array(251).fill('Island') })).toEqual([]);
    const hostile = Object.defineProperty({}, 'formatId', {
      get() {
        throw new Error('boom');
      },
    });
    expect(projectMatchDetails(hostile)).toEqual([]);
  });

  it('matches only the client’s own match and deck routes', () => {
    expect(API_CONTRACT.matchDetailsPath.test('/api/matches/00000000-0000-4000-8000-000000000001')).toBe(
      true,
    );
    expect(API_CONTRACT.matchDetailsPath.test('/api/matches/00000000-0000-4000-8000-000000000001/deck')).toBe(
      false,
    );
    expect(API_CONTRACT.deckPath.test('/api/decks')).toBe(false);
    expect(API_CONTRACT.deckPath.test('/api/decks/00000000-0000-4000-8000-000000000001')).toBe(true);
  });
});

describe('projectDeckLibrary on the client’s single-deck response', () => {
  it('reads formatId (not the game kind) and { name, quantity } lists', () => {
    const [deck] = projectDeckLibrary([
      {
        id: '00000000-0000-4000-8000-0000000000aa',
        name: 'Azorius Flicker',
        format: 'constructed',
        formatId: 'Pauper',
        owner: { email: 'someone@example.com' },
        cards: [
          { name: 'Ephemerate', quantity: 4 },
          { name: 'Mulldrifter', quantity: 3 },
        ],
        sideboard: ['Prismatic Strands', 'Prismatic Strands'],
      },
    ]);
    expect(deck).toEqual({
      id: '00000000-0000-4000-8000-0000000000aa',
      name: 'Azorius Flicker',
      format: 'pauper',
      folder: null,
      mainboard: [
        { name: 'Ephemerate', count: 4 },
        { name: 'Mulldrifter', count: 3 },
      ],
      sideboard: [{ name: 'Prismatic Strands', count: 2 }],
    });
  });
});

describe('who plays: device only, bounded (ADR-0063)', () => {
  it('reads the match id and usernames only; a bad id or name is left out', () => {
    expect(
      projectMatchDetails({
        id: 'not-a-uuid',
        participants: [
          { username: '  Ann  ', userId: 'u1', email: 'a@x' },
          { username: 'x'.repeat(65) },
          { username: 3 },
        ],
      }),
    ).toEqual([
      { kind: 'match-identity', participants: [{ name: 'Ann', bot: false }] },
      { kind: 'match-players', vsBot: false },
    ]);
  });

  it('crosses the bridge as names and bot flags only, eight at most', () => {
    const ok = (m: unknown) => BridgeEnvelopeSchema.safeParse(envelope([m as never])).success;
    expect(ok({ kind: 'match-identity', participants: [{ name: 'Ann', bot: false }] })).toBe(true);
    expect(ok({ kind: 'match-identity', participants: [{ name: 'Ann', bot: false, userId: 'u1' }] })).toBe(
      false,
    );
    expect(ok({ kind: 'match-identity', id: 'x', participants: [] })).toBe(false);
    expect(ok({ kind: 'match-identity', participants: Array(9).fill({ name: 'A', bot: false }) })).toBe(
      false,
    );
    expect(ok({ kind: 'seat-names', names: [{ seat: '0', name: 'x'.repeat(65) }] })).toBe(false);
    expect(ok({ kind: 'seat-names', names: [{ seat: '0', name: 'Ann', rating: 1500 }] })).toBe(false);
  });
});
