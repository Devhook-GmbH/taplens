import { PROTOCOL_CONTRACT } from './contract.ts';

/**
 * Strict allow-list projection of the endstep.cc game stream (ADR-0015). Runs inside the page
 * (MAIN world) on every incoming frame of the game socket, BEFORE anything crosses the bridge to
 * the isolated content script, so it is dependency-free (no Zod: tiny bundle) and builds brand-new
 * objects from primitive fields only. Whatever is not listed here — tokens, tickets, internal ids,
 * player names, log messages, hidden cards, unknown fields — never leaves the page.
 */

/** Tag of the window messages the tap posts to the isolated content script (see bridge.ts). */
export const BRIDGE_SOURCE = 'taplens:endstep-tap';
export const BRIDGE_VERSION = 1;

/** Public facts about a match, the only shapes the bridge ever carries. */
export type PublicGameMessage =
  /** A game began; `firstSeat` plays first. */
  | { readonly kind: 'game-started'; readonly firstSeat: string }
  /** A turn began (used to open a game when attaching mid-game). */
  | { readonly kind: 'turn-began'; readonly seat: string; readonly turnNumber: number }
  /** A card became visible to both players (played, cast, or moved to a public zone). */
  | { readonly kind: 'card-public'; readonly seat: string; readonly card: string }
  /** A game ended; `winnerSeat` null = draw. */
  | { readonly kind: 'game-outcome'; readonly winnerSeat: string | null }
  /** Match score and turn snapshot (from full states, e.g. when attaching mid-game). */
  | {
      readonly kind: 'score';
      readonly gameNumber: number;
      readonly gamesPerMatch: number;
      readonly winsBySeat: readonly number[];
      readonly isMatchOver: boolean;
      readonly active: boolean;
      readonly turnNumber: number | null;
      readonly activeSeat: string | null;
    };

export type FrameProjection =
  | { readonly kind: 'messages'; readonly messages: readonly PublicGameMessage[] }
  /** The stream speaks a protocol version we do not support: stop tracking, silently. */
  | { readonly kind: 'unsupported-protocol' }
  /** Not a game message (pings, attach handshakes, deltas, anything unknown). */
  | { readonly kind: 'ignored' };

const IGNORED: FrameProjection = { kind: 'ignored' };
const GAME_TYPE = /"type"\s*:\s*"GAME_(?:EVENT|STATE|OVER)"/;
const SEAT = /^[0-7]$/;
const MAX_NAME = 200;

type Dict = Readonly<Record<string, unknown>>;
const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v);
const seat = (v: unknown): string | null => (typeof v === 'string' && SEAT.test(v) ? v : null);
const count = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 99 ? v : null;
const publicCard = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const name = v.trim();
  return name.length > 0 && name.length <= MAX_NAME && name !== PROTOCOL_CONTRACT.hiddenCardName
    ? name
    : null;
};
const isPublicZone = (v: unknown): boolean =>
  typeof v === 'string' && (PROTOCOL_CONTRACT.publicZones as readonly string[]).includes(v);

/** Is this socket URL the game stream (and nothing else: auth, lobby and profile sockets are not)? */
export const isGameSocketUrl = (url: string | URL): boolean => {
  try {
    const u = new URL(String(url));
    return (
      u.protocol === 'wss:' &&
      PROTOCOL_CONTRACT.hosts.test(u.hostname) &&
      PROTOCOL_CONTRACT.gameSocketPath.test(u.pathname)
    );
  } catch {
    return false;
  }
};

const projectEvent = (e: Dict): PublicGameMessage | null => {
  switch (e.type) {
    case 'GAME_STARTED': {
      const firstSeat = seat(e.playerIndex);
      return firstSeat ? { kind: 'game-started', firstSeat } : null;
    }
    case 'TURN_BEGAN': {
      const s = seat(e.playerIndex);
      const turnNumber =
        typeof e.turnNumber === 'number' && Number.isInteger(e.turnNumber) ? e.turnNumber : null;
      return s && turnNumber !== null && turnNumber >= 1 && turnNumber <= 999
        ? { kind: 'turn-began', seat: s, turnNumber }
        : null;
    }
    case 'SPELL_CAST':
    case 'LAND_PLAYED': {
      const s = seat(e.playerIndex);
      const card = publicCard(e.cardName);
      return s && card ? { kind: 'card-public', seat: s, card } : null;
    }
    case 'CARD_ZONE_CHANGE': {
      const s = seat(e.zoneOwnerIndex);
      const card = publicCard(e.cardName);
      return s && card && isPublicZone(e.toZone) ? { kind: 'card-public', seat: s, card } : null;
    }
    case 'GAME_OUTCOME':
      return { kind: 'game-outcome', winnerSeat: seat(e.playerIndex) };
    default:
      return null;
  }
};

const projectState = (p: Dict): PublicGameMessage | null => {
  const score = isDict(p.matchScore) ? p.matchScore : null;
  if (!score) return null;
  const gameNumber = count(score.gameNumber);
  const gamesPerMatch = count(score.gamesPerMatch);
  const wins = Array.isArray(score.winsBySeat) ? score.winsBySeat.map(count) : [];
  if (
    gameNumber === null ||
    gamesPerMatch === null ||
    wins.length === 0 ||
    wins.length > 8 ||
    wins.includes(null)
  )
    return null;
  const turn = typeof p.turnNumber === 'string' ? Number.parseInt(p.turnNumber, 10) : Number.NaN;
  return {
    kind: 'score',
    gameNumber,
    gamesPerMatch,
    winsBySeat: wins as number[],
    isMatchOver: score.isMatchOver === true,
    active: p.status === 'ACTIVE',
    turnNumber: Number.isInteger(turn) && turn >= 0 && turn <= 999 ? turn : null,
    activeSeat: seat(p.activePlayerId),
  };
};

/** Projects one incoming frame of the game socket. Never throws. */
export const projectFrame = (data: unknown): FrameProjection => {
  let frame: unknown = data;
  if (typeof data === 'string') {
    // Cheap pre-filter (key-order independent): skip parsing pings, deltas and anything not ours.
    if (!GAME_TYPE.test(data)) return IGNORED;
    try {
      frame = JSON.parse(data);
    } catch {
      return IGNORED;
    }
  }
  if (!isDict(frame) || !(PROTOCOL_CONTRACT.messageTypes as readonly unknown[]).includes(frame.type))
    return IGNORED;
  if (frame.protocolVersion !== PROTOCOL_CONTRACT.supportedVersion) return { kind: 'unsupported-protocol' };
  if (!isDict(frame.payload)) return IGNORED;
  const message = frame.type === 'GAME_EVENT' ? projectEvent(frame.payload) : projectState(frame.payload);
  return message ? { kind: 'messages', messages: [message] } : IGNORED;
};
