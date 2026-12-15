import { normalizeFormatName } from '../metagame/format-detection.ts';
import type { FormatName } from '../schemas/formats.ts';
import { PROTOCOL_CONTRACT } from './contract.ts';

/**
 * Strict allow-list projection of the endstep.cc game stream (ADR-0015, ADR-0016). Runs inside the
 * page (MAIN world) on every incoming frame of the game socket, BEFORE anything crosses the bridge
 * to the isolated content script, so it is dependency-free (no Zod: tiny bundle) and builds
 * brand-new objects from primitive fields only. Whatever is not listed here — tokens, tickets,
 * player names, log messages, hidden cards, oracle text, unknown fields — never leaves the page.
 *
 * Own cards (ADR-0016): the server sends each player their own hand by name and every other hand as
 * hidden placeholders. A hand is projected only when the server sent it in full (every card named,
 * none face down), i.e. only the viewer's own; an opponent's hand never produces anything.
 *
 * Spectator mode: when the viewer is not one of the players (explicit flag in a full state, or every
 * player's hand sent only as hidden placeholders), a `spectator` message tells the tracker that no
 * seat is the viewer's: the match is then shown but never recorded.
 */

/** Tag of the window messages the tap posts to the isolated content script (see bridge.ts). */
export const BRIDGE_SOURCE = 'taplens:endstep-tap';
export const BRIDGE_VERSION = 1;

/** Zones of a player's own cards, as they appear in a full state. */
export type OwnZone = 'hand' | 'battlefield' | 'graveyard' | 'exile' | 'stack';

/** One of the player's own cards: per-game instance id (stable across zones) and name. */
export interface OwnCard {
  readonly id: number;
  readonly name: string;
  readonly zone: OwnZone;
}

/** Facts about a match the bridge may carry: public ones, plus the viewer's own cards. */
export type PublicGameMessage =
  /** A game began; `firstSeat` plays first. */
  | { readonly kind: 'game-started'; readonly firstSeat: string }
  /** A player kept their opening hand (cards put back after this go to the bottom of the library). */
  | { readonly kind: 'hand-kept'; readonly seat: string }
  /** A turn began (used to open a game when attaching mid-game). */
  | { readonly kind: 'turn-began'; readonly seat: string; readonly turnNumber: number }
  /** A card became visible to both players (played, cast, or moved to a public zone). */
  | { readonly kind: 'card-public'; readonly seat: string; readonly card: string }
  /** The match format, when the client names it (only our format names, never free text). */
  | { readonly kind: 'match-format'; readonly format: FormatName }
  /**
   * The viewer is watching, not playing: no seat is theirs. `flag` = the client said so;
   * `hidden-hands` = every player's hand arrived as hidden placeholders only.
   */
  | { readonly kind: 'spectator'; readonly reason: 'flag' | 'hidden-hands' }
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
    }
  /**
   * A player's own cards outside the library (from a full state whose hand was sent in full: the
   * viewer's), with library and hand sizes. `complete` is false when one of them could not be
   * identified (face down, unnamed): exact draw odds are then impossible.
   */
  | {
      readonly kind: 'own-cards';
      readonly seat: string;
      readonly librarySize: number;
      readonly handSize: number;
      readonly complete: boolean;
      readonly cards: readonly OwnCard[];
    }
  /**
   * Something put a card into a player's library or revealed cards (the order of that library may
   * no longer be random). Never carries a card name.
   */
  | {
      readonly kind: 'library-touched';
      readonly seat: string;
      readonly reason: 'to-library' | 'revealed';
      /** 'Hand' for a card put back from the hand (London mulligan), else null. */
      readonly fromZone: 'Hand' | null;
      readonly cardIds: readonly number[];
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
/** Bounds of the own-cards message (a 250-card deck at most, see DeckSchema). */
export const MAX_OWN_CARDS = 250;
const MAX_CARD_ID = 1_000_000;
const MAX_IDS = 20;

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
const cardId = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_CARD_ID ? v : null;
const cardIds = (v: unknown): number[] =>
  (Array.isArray(v) ? v : [v])
    .map(cardId)
    .filter((id): id is number => id !== null)
    .slice(0, MAX_IDS);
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

const projectEvent = (e: Dict): PublicGameMessage[] => {
  switch (e.type) {
    case 'GAME_STARTED': {
      const firstSeat = seat(e.playerIndex);
      return firstSeat ? [{ kind: 'game-started', firstSeat }] : [];
    }
    case 'HAND_KEPT': {
      const s = seat(e.playerIndex);
      return s ? [{ kind: 'hand-kept', seat: s }] : [];
    }
    case 'TURN_BEGAN': {
      const s = seat(e.playerIndex);
      const turnNumber =
        typeof e.turnNumber === 'number' && Number.isInteger(e.turnNumber) ? e.turnNumber : null;
      return s && turnNumber !== null && turnNumber >= 1 && turnNumber <= 999
        ? [{ kind: 'turn-began', seat: s, turnNumber }]
        : [];
    }
    case 'SPELL_CAST':
    case 'LAND_PLAYED': {
      const s = seat(e.playerIndex);
      const card = publicCard(e.cardName);
      return s && card ? [{ kind: 'card-public', seat: s, card }] : [];
    }
    case 'CARD_ZONE_CHANGE': {
      const s = seat(e.zoneOwnerIndex);
      if (!s) return [];
      if (e.toZone === PROTOCOL_CONTRACT.libraryZone)
        return [
          {
            kind: 'library-touched',
            seat: s,
            reason: 'to-library',
            fromZone: e.fromZone === 'Hand' ? 'Hand' : null,
            cardIds: cardIds(e.cardId),
          },
        ];
      const card = publicCard(e.cardName);
      return card && isPublicZone(e.toZone) ? [{ kind: 'card-public', seat: s, card }] : [];
    }
    case 'CARD_REVEALED': {
      // Whose library is concerned is not explicit: flag every seat the event names (fail closed).
      const ids = cardIds(e.cardIds ?? e.cardId);
      const seats = [...new Set([seat(e.playerIndex), seat(e.ownerEcho)])].filter(
        (s): s is string => s !== null,
      );
      return seats.map((s) => ({
        kind: 'library-touched',
        seat: s,
        reason: 'revealed',
        fromZone: null,
        cardIds: ids,
      }));
    }
    case 'GAME_OUTCOME':
      return [{ kind: 'game-outcome', winnerSeat: seat(e.playerIndex) }];
    default:
      return [];
  }
};

const OWN_ZONES: ReadonlyArray<readonly [key: string, zone: OwnZone]> = [
  ['battlefield', 'battlefield'],
  ['graveyard', 'graveyard'],
  ['exile', 'exile'],
];

/** The hand was sent in full: every card named and face up (only ever true for the viewer). */
const handInFull = (hand: unknown, handSize: number | null): hand is Dict[] =>
  Array.isArray(hand) &&
  handSize !== null &&
  hand.length === handSize &&
  hand.every((c) => isDict(c) && c.faceDown !== true && publicCard(c.name) && cardId(c.id) !== null);

const projectOwnCards = (p: Dict): PublicGameMessage[] => {
  if (!Array.isArray(p.players)) return [];
  const players = p.players.filter(isDict);
  const out: PublicGameMessage[] = [];
  for (const player of players) {
    const s = seat(player.id);
    const librarySize = typeof player.librarySize === 'number' ? player.librarySize : -1;
    const handSize = count(player.handSize);
    if (!s || !Number.isInteger(librarySize) || librarySize < 0 || librarySize > MAX_OWN_CARDS) continue;
    if (!handInFull(player.hand, handSize)) continue;
    let complete = true;
    const cards: OwnCard[] = [];
    const add = (c: unknown, zone: OwnZone) => {
      if (!isDict(c) || c.ownerId !== s || c.isToken === true || c.isCopyOfRealCard === true) return;
      const id = cardId(c.id);
      const name = c.faceDown === true ? null : publicCard(c.name);
      if (id === null || name === null) complete = false;
      else cards.push({ id, name, zone });
    };
    for (const c of player.hand) add(c, 'hand');
    for (const holder of players)
      for (const [key, zone] of OWN_ZONES)
        if (Array.isArray(holder[key])) for (const c of holder[key]) add(c, zone);
    if (Array.isArray(p.stack)) for (const c of p.stack) add(c, 'stack');
    if (cards.length > MAX_OWN_CARDS) continue;
    out.push({ kind: 'own-cards', seat: s, librarySize, handSize: handSize ?? 0, complete, cards });
  }
  return out;
};

const projectScore = (p: Dict): PublicGameMessage | null => {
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

const projectFormat = (p: Dict): PublicGameMessage | null => {
  const holders = [p, isDict(p.matchScore) ? p.matchScore : null].filter((h): h is Dict => h !== null);
  for (const holder of holders)
    for (const key of PROTOCOL_CONTRACT.formatKeys) {
      const format = normalizeFormatName(holder[key]);
      if (format) return { kind: 'match-format', format };
    }
  return null;
};

const isHiddenCard = (c: unknown): boolean =>
  isDict(c) && (c.faceDown === true || c.name === PROTOCOL_CONTRACT.hiddenCardName);

/** An explicit spectator flag (`true`) or spectator role on this object, nothing inferred. */
const isFlaggedSpectator = (d: Dict): boolean =>
  PROTOCOL_CONTRACT.spectatorFlagKeys.some((key) => d[key] === true) ||
  PROTOCOL_CONTRACT.viewerRoleKeys.some((key) => {
    const role = d[key];
    return (
      typeof role === 'string' &&
      (PROTOCOL_CONTRACT.spectatorRoles as readonly string[]).includes(role.trim().toLowerCase())
    );
  });

/**
 * Explicit evidence only, at the top level or exactly one level down: a room/table object or the
 * viewer's own entry. Never deeper, never inferred from a missing seat.
 */
const hasSpectatorFlag = (p: Dict): boolean =>
  isFlaggedSpectator(p) ||
  [...PROTOCOL_CONTRACT.spectatorScopeKeys, ...PROTOCOL_CONTRACT.viewerKeys].some((key) => {
    const nested = p[key];
    return isDict(nested) && isFlaggedSpectator(nested);
  });

/**
 * Is the viewer a spectator? An explicit flag wins; otherwise every listed player must hold a
 * non-empty hand sent in full length but only as hidden placeholders. A player with an empty or
 * absent hand gives no evidence (a hellbent viewer, or a trimmed state): never a false spectator.
 */
const projectSpectator = (p: Dict): PublicGameMessage | null => {
  if (hasSpectatorFlag(p)) return { kind: 'spectator', reason: 'flag' };
  const players = Array.isArray(p.players) ? p.players : [];
  const allHidden =
    players.length >= 2 &&
    players.every((player) => {
      if (!isDict(player)) return false;
      const handSize = count(player.handSize);
      return (
        handSize !== null &&
        handSize > 0 &&
        Array.isArray(player.hand) &&
        player.hand.length === handSize &&
        player.hand.every(isHiddenCard)
      );
    });
  return allHidden ? { kind: 'spectator', reason: 'hidden-hands' } : null;
};

const projectState = (p: Dict): PublicGameMessage[] => {
  const spectator = projectSpectator(p);
  const score = projectScore(p);
  const format = projectFormat(p);
  // Spectator first: the tracker must know before it reads anything else of this state.
  return [
    ...(spectator ? [spectator] : []),
    ...(score ? [score] : []),
    ...(format ? [format] : []),
    ...(spectator ? [] : projectOwnCards(p)),
  ];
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
  const messages = frame.type === 'GAME_EVENT' ? projectEvent(frame.payload) : projectState(frame.payload);
  return messages.length > 0 ? { kind: 'messages', messages } : IGNORED;
};
