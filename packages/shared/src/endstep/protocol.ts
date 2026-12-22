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
 * Non-card objects: tokens, token copies, emblems and other objects the game creates are never a
 * player's cards (see `isNonCardObject`). Events carry no token flag, so each socket keeps a
 * `NonCardObjects` memory of the ids the full states flagged, and drops events about them.
 *
 * Reconnects (ADR-0031): a reconnected socket may replay what the viewer missed bundled in one
 * `ATTACH` frame; its frames are projected one by one. Events already projected on this match's
 * stream (same game, `sequenceNumber` not higher than the last one seen) are dropped by a
 * `ReplayGuard` kept across the match's sockets, so nothing is counted twice. Every full state also
 * lists the cards in public zones by owner (`board`), so a page joined mid-game, or a socket that
 * missed casts, still knows what is on the table (Commander: the commanders in the command zone).
 *
 * Spectator mode: when the viewer is not one of the players (explicit flag in a full state, or every
 * player's hand sent only as hidden placeholders), a `spectator` message tells the tracker that no
 * seat is the viewer's: the match is then shown but never recorded.
 */

/** Tag of the window messages the tap posts to the isolated content script (see bridge.ts). */
export const BRIDGE_SOURCE = 'taplens:endstep-tap';
export const BRIDGE_VERSION = 1;
/**
 * The isolated script greets the tap when it starts (ADR-0060); a tap that reports the viewer's own
 * actions answers `TAP_READY_KIND`, and announces itself the same way when it is installed.
 */
export const TAP_HELLO_KIND = 'hello';
export const TAP_READY_KIND = 'tap-ready';

/** Zones of a player's own cards, as they appear in a full state. */
export type OwnZone = 'hand' | 'battlefield' | 'graveyard' | 'exile' | 'stack' | 'command';

/** One of the player's own cards: per-game instance id (stable across zones) and name. */
export interface OwnCard {
  readonly id: number;
  readonly name: string;
  readonly zone: OwnZone;
  /** Whether the card is a land, when the state gives its types (ADR-0062). */
  readonly land?: boolean | undefined;
}

/** A land among a card's types ("Land", "Basic Land", "Land Creature"); undefined = no types given. */
const isLandCard = (c: Dict): boolean | undefined =>
  Array.isArray(c.types) ? c.types.some((t) => typeof t === 'string' && /\bland\b/i.test(t)) : undefined;

/** Facts about a match the bridge may carry: public ones, plus the viewer's own cards. */
export type PublicGameMessage =
  /** A game began; `firstSeat` plays first. */
  | { readonly kind: 'game-started'; readonly firstSeat: string }
  /**
   * A player kept their opening hand (cards put back after this go to the bottom of the library);
   * `handSize` = the hand they keep once those are put back (the client's `amount`), when it says.
   */
  | { readonly kind: 'hand-kept'; readonly seat: string; readonly handSize?: number | undefined }
  /**
   * Every player's opening hand is settled (mulligans over): the hand size kept and the number of
   * mulligans taken, as the client counts them. Numbers only.
   */
  | {
      readonly kind: 'hand-settled';
      readonly seat: string;
      readonly handSize: number;
      readonly mulligans: number;
    }
  /** A turn began (used to open a game when attaching mid-game). */
  | { readonly kind: 'turn-began'; readonly seat: string; readonly turnNumber: number }
  /**
   * A card of `seat` became visible: played, cast, or moved to a public zone — or, with `revealed`,
   * shown by name to the viewer from a hidden zone (a hand or library revealed by an effect, or
   * revealed on its way to a hand), which the client lists among its reveals.
   */
  | {
      readonly kind: 'card-public';
      readonly seat: string;
      readonly card: string;
      readonly revealed?: true | undefined;
      /** Its per-game instance id (stable across zones), when the event names one: tells copies apart. */
      readonly id?: number | undefined;
    }
  /**
   * The cards a full state shows in public zones (battlefield, graveyard, exile, the spells on the
   * stack, the commanders in the command zone), by owner: what a page joining mid-game would miss.
   * One entry per instance (`ids`, aligned, null = none named; a name repeats for several copies).
   * `commanders`: those of `cards` the state flags as the owner's commander (ADR-0046).
   */
  | {
      readonly kind: 'board';
      readonly seat: string;
      readonly cards: readonly string[];
      readonly ids?: ReadonlyArray<number | null> | undefined;
      readonly commanders?: readonly string[] | undefined;
    }
  /** The match format, when the client names it (only our format names, never free text). */
  | { readonly kind: 'match-format'; readonly format: FormatName }
  /**
   * From the match details (ADR-0060): whether a bot sits at the table (a practice match). Only the
   * participants' bot flags are read, never who they are.
   */
  | { readonly kind: 'match-players'; readonly vsBot: boolean }
  /**
   * From the match details (ADR-0063, device only): the client's id of the match and who plays it.
   * Usernames never go further than the background, which keeps a keyed fingerprint of the opponent's.
   */
  | {
      readonly kind: 'match-identity';
      readonly id?: string | undefined;
      readonly participants: ReadonlyArray<{ readonly name: string; readonly bot: boolean }>;
    }
  /** Each seat's in-game name, from a full state (ADR-0063): to tell the opponent among the participants. */
  | {
      readonly kind: 'seat-names';
      readonly names: ReadonlyArray<{ readonly seat: string; readonly name: string }>;
    }
  /** From the match details (ADR-0061): how the match is played. */
  | {
      readonly kind: 'match-setup';
      readonly gamesPerMatch?: number | undefined;
      readonly ranked?: boolean | undefined;
    }
  /**
   * The viewer sent a game action from this page (ADR-0060): this tab plays the match. The client
   * sends every match to every open tab of the account; one that only shows it never acts. Nothing of
   * the action itself is read.
   */
  | { readonly kind: 'viewer-acted' }
  /**
   * The viewer is watching, not playing: no seat is theirs. `flag` = the client said so;
   * `hidden-hands` = every player's hand arrived as hidden placeholders only.
   */
  | { readonly kind: 'spectator'; readonly reason: 'seat' | 'flag' | 'hidden-hands' }
  /**
   * The match is over without a word of its result (ADR-0061): its last state (`over`, after the
   * score it carries) or the server dropped the game (`gone`). Decided games stand, as when leaving.
   */
  | { readonly kind: 'match-ended'; readonly reason: 'over' | 'gone' }
  /** The stream's own word on the viewer's seat (`viewerSeat` of a full state, ADR-0061). */
  | { readonly kind: 'viewer'; readonly seat: string }
  /** A game ended; `winnerSeat` null = draw. */
  | { readonly kind: 'game-outcome'; readonly winnerSeat: string | null }
  /** Match score and turn snapshot (from full states, e.g. when attaching mid-game). */
  | {
      readonly kind: 'score';
      readonly gameNumber: number;
      readonly gamesPerMatch: number;
      readonly winsBySeat: readonly number[];
      /** Games finished in the match (draws included), as the client counts them for its next game. */
      readonly gamesPlayed?: number | undefined;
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
   * The viewer's OWN main deck registered for this match, as the client's match details list it
   * (ADR-0025). Never the opponent's: the client only ever sends the viewer their own list.
   */
  | {
      readonly kind: 'own-decklist';
      readonly mainboard: readonly { readonly name: string; readonly count: number }[];
    }
  /**
   * The viewer's own sideboarding prompt between two games (ADR-0025): `options` in prompt order,
   * the first `mainCount` being the main deck of the game just played, the rest the sideboard.
   */
  | {
      readonly kind: 'sideboarding';
      readonly options: readonly string[];
      readonly mainCount: number;
    }
  /**
   * The viewer answered their sideboarding prompt: positions of the options kept in the main deck,
   * or null when they kept it as it was (decline). Read from the viewer's own outgoing action.
   */
  | { readonly kind: 'sideboard-submitted'; readonly kept: readonly number[] | null }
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
const GAME_TYPE = /"type"\s*:\s*"(?:GAME_(?:EVENT|STATE|OVER|GONE)|ATTACH)"/;
const STATUS_TYPE = /"type"\s*:\s*"MATCH_STATUS"/;
/** A delta is parsed only when it may carry the sideboarding prompt (deltas are frequent). */
const SIDEBOARD_DELTA = /"type"\s*:\s*"GAME_DELTA"/;
const SIDEBOARD_MARK = /"contextType"\s*:\s*"sideboard"/;
const SIDEBOARD_ANSWER = /"type"\s*:\s*"(?:SIDEBOARD_SUBMIT|DECLINE)"/;
/** Longest outgoing frame looked at (a sideboard answer is a few hundred bytes). */
const MAX_OUTGOING = 20_000;
const SEAT = /^[0-7]$/;
/** Largest opening hand / mulligan count accepted (a hand of 7, room for variants). */
const MAX_HAND = 20;
const MAX_NAME = 200;
/** Bounds of the own-cards message (a 250-card deck at most, see DeckSchema). */
export const MAX_OWN_CARDS = 250;
const MAX_CARD_ID = 1_000_000;
const MAX_IDS = 20;
/** Messages one bridge envelope carries at most: the tap posts longer projections in parts. */
export const MAX_BRIDGE_MESSAGES = 20;
/** Names read from one reveal (fits in one bridge envelope). */
const MAX_REVEALED = 15;
/** Cards of one owner read from one full state's public zones. */
export const MAX_BOARD = 200;
/** Commanders named per owner in one board message (two partners; a stolen one besides). */
export const MAX_COMMANDERS = 4;
/** Frames read from one replay bundle (a reconnect): the most recent ones. */
const MAX_REPLAYED = 3000;
/** Above this, a `sequenceNumber` is a hash-like tag (reveals), not a position in the game. */
const UNSEQUENCED = 1e12;

type Dict = Readonly<Record<string, unknown>>;
const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v);
const seat = (v: unknown): string | null => (typeof v === 'string' && SEAT.test(v) ? v : null);
const count = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 99 ? v : null;
/** A hand size or a mulligan count: an opening hand never holds more than a few cards. */
const handCount = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_HAND ? v : null;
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
/** `{ id }` when the event names exactly one valid instance id, else nothing (copies fall back to 1). */
const withId = (v: unknown): { id?: number } => {
  const ids = cardIds(v);
  return ids.length === 1 && ids[0] !== undefined ? { id: ids[0] } : {};
};
const isPublicZone = (v: unknown): boolean =>
  typeof v === 'string' && (PROTOCOL_CONTRACT.publicZones as readonly string[]).includes(v);

/**
 * Game objects that are not cards of a deck: tokens, token copies of real cards, emblems, dungeons.
 * Read from the stream's own metadata, as the client itself does (bundle checked 2026-12-15): a
 * full-state object flagged `isToken` or `isCopyOfRealCard` (a token copy carries a real card's
 * name, so its flag is the only evidence), or whose `types` include a non-deck type. Events carry no
 * such flag: they are matched by `cardId` against the objects of earlier full states and of
 * `TOKEN_CREATED` events. Last resort, for a token created and gone before any full state: the
 * engine names tokens "<name> Token" ("Clue Token"), which no real card name matches.
 */
const NON_CARD_TYPE = /^\s*(?:token|emblem|dungeon)\s*$/i;
const TOKEN_NAME = /\sToken\s*$/i;
/** Most non-card ids remembered for one game; a full memory starts over (states re-teach it). */
const MAX_NON_CARDS = 2000;
const isTokenName = (v: unknown): boolean => typeof v === 'string' && TOKEN_NAME.test(v);
const isNonCardObject = (o: Dict, name: unknown): boolean =>
  o.isToken === true ||
  o.isCopyOfRealCard === true ||
  (Array.isArray(o.types) && o.types.some((t) => typeof t === 'string' && NON_CARD_TYPE.test(t))) ||
  isTokenName(name);

/**
 * The current game's non-card objects (tokens, copies…) by per-game instance id, learnt from full
 * states and token-creation events: one per game socket, forgotten when a new game starts.
 */
export type NonCardObjects = Set<number>;

/**
 * Where one match's event stream stands (ADR-0031), kept across the sockets of that match: game
 * number and total wins of the last full state, last `sequenceNumber` seen in this game, and whether
 * its outcome came. Another game number, or fewer wins (a new match), starts the numbering over.
 */
export interface ReplayGuard {
  game: number;
  wins: number;
  seq: number;
  ended: boolean;
}
export const replayGuard = (): ReplayGuard => ({ game: 0, wins: 0, seq: 0, ended: false });

/** Events outside the game's numbering (hash-like or out-of-order numbers): never dropped, never counted. */
const UNORDERED_EVENTS: ReadonlySet<unknown> = new Set([
  'CARD_REVEALED',
  'CARD_REVEALED_TO_HAND',
  'VALUE_CHOSEN',
]);

/** An event already projected on this stream (replayed after a reconnect)? Advances the guard. */
const isReplay = (e: Dict, guard: ReplayGuard): boolean => {
  const seq = e.sequenceNumber;
  if (typeof seq !== 'number' || !Number.isInteger(seq) || seq < 0 || seq >= UNSEQUENCED) return false;
  // A reveal is sent apart from the game's numbered stream (its number may even look like one): its
  // cards are idempotent downstream, so a repeat costs nothing, while a number taken at face value
  // could drop it, or every later event of the game (ADR-0032).
  if (UNORDERED_EVENTS.has(e.type)) return false;
  // Numbers restart with each game: once a game is over, the next GAME_STARTED opens another.
  if (e.type === 'GAME_STARTED' && guard.ended) {
    guard.seq = 0;
    guard.ended = false;
  }
  if (seq <= guard.seq) return true;
  guard.seq = seq;
  if (e.type === 'GAME_OUTCOME') guard.ended = true;
  return false;
};

const followState = (score: ScoreMessage, guard: ReplayGuard): void => {
  const wins = score.winsBySeat.reduce((t, w) => t + w, 0);
  if ((guard.game !== 0 && score.gameNumber !== guard.game) || wins < guard.wins) {
    guard.seq = 0;
    guard.ended = false;
  }
  guard.game = score.gameNumber;
  guard.wins = wins;
};

const remember = (memory: NonCardObjects, id: number | null): void => {
  if (id === null) return;
  if (memory.size >= MAX_NON_CARDS) memory.clear();
  memory.add(id);
};

/** A card of a deck: neither flagged nor remembered as a token, copy or other created object. */
const isDeckCard = (e: Dict, memory: NonCardObjects): boolean =>
  !isNonCardObject(e, e.cardName) && !cardIds(e.cardId).some((id) => memory.has(id));

const NON_CARD_ZONES = ['battlefield', 'graveyard', 'exile', 'commandZone'] as const;

/**
 * A card of a public zone, as a full state lists it: a stack entry may wrap its card (`sourceCard`)
 * and is no card at all when it is an ability; the command zone holds commanders (flagged) but also
 * the client's own effect objects. Null = not a card of a deck.
 */
const zoneCard = (c: unknown, key: string, memory: NonCardObjects): Dict | null => {
  if (!isDict(c)) return null;
  const card = isDict(c.sourceCard) ? (c.isAbility === true ? null : c.sourceCard) : c;
  if (!card || isNonCardObject(card, card.name) || memory.has(cardId(card.id) ?? -1)) return null;
  return key !== PROTOCOL_CONTRACT.commandZoneKey || card.isCommander === true ? card : null;
};

/** Remembers every object of a full state flagged as a non-card one. */
const learnNonCards = (p: Dict, memory: NonCardObjects): void => {
  const players = Array.isArray(p.players) ? p.players.filter(isDict) : [];
  const objects: unknown[] = Array.isArray(p.stack) ? [...p.stack] : [];
  for (const player of players)
    for (const key of NON_CARD_ZONES) if (Array.isArray(player[key])) objects.push(...player[key]);
  for (const o of objects) if (isDict(o) && isNonCardObject(o, o.name)) remember(memory, cardId(o.id));
};

const socketPathIs = (url: string | URL, path: RegExp): boolean => {
  try {
    const u = new URL(String(url));
    return u.protocol === 'wss:' && PROTOCOL_CONTRACT.hosts.test(u.hostname) && path.test(u.pathname);
  } catch {
    return false;
  }
};

/** Is this socket URL the game stream (and nothing else: auth, lobby and profile sockets are not)? */
export const isGameSocketUrl = (url: string | URL): boolean =>
  socketPathIs(url, PROTOCOL_CONTRACT.gameSocketPath);

/** Is it the client's main socket, whose outgoing sideboarding answer alone is read (ADR-0053)? */
export const isActionSocketUrl = (url: string | URL): boolean =>
  socketPathIs(url, PROTOCOL_CONTRACT.actionSocketPath);

const projectEvent = (e: Dict, memory: NonCardObjects): PublicGameMessage[] => {
  switch (e.type) {
    case 'TOKEN_CREATED':
      for (const id of cardIds(e.cardIds ?? e.cardId)) remember(memory, id);
      return [];
    case 'GAME_STARTED': {
      // Instance ids are per game: the previous game's tokens say nothing about this one.
      memory.clear();
      const firstSeat = seat(e.playerIndex);
      return firstSeat ? [{ kind: 'game-started', firstSeat }] : [];
    }
    case 'HAND_KEPT': {
      const s = seat(e.playerIndex);
      const handSize = handCount(e.amount);
      return s ? [{ kind: 'hand-kept', seat: s, ...(handSize === null ? {} : { handSize }) }] : [];
    }
    case 'HAND_SETTLED': {
      const s = seat(e.playerIndex);
      const handSize = handCount(e.amount);
      const mulligans = handCount(e.mulligans);
      return s && handSize !== null && mulligans !== null
        ? [{ kind: 'hand-settled', seat: s, handSize, mulligans }]
        : [];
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
      return s && card && isDeckCard(e, memory)
        ? [{ kind: 'card-public', seat: s, card, ...withId(e.cardId) }]
        : [];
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
      return card && isPublicZone(e.toZone) && isDeckCard(e, memory)
        ? [{ kind: 'card-public', seat: s, card, ...withId(e.cardId) }]
        : [];
    }
    case 'CARD_REVEALED':
    case 'CARD_REVEALED_TO_HAND': {
      // Whose library is concerned is not explicit: flag every seat the event names (fail closed).
      const ids = cardIds(e.cardIds ?? e.cardId);
      const seats =
        e.type === 'CARD_REVEALED'
          ? [...new Set([seat(e.playerIndex), seat(e.ownerEcho)])].filter((s): s is string => s !== null)
          : [];
      const touched = seats.map(
        (s): PublicGameMessage => ({
          kind: 'library-touched',
          seat: s,
          reason: 'revealed',
          fromZone: null,
          cardIds: ids,
        }),
      );
      // The cards belong to the player whose zone was revealed (`playerIndex`): the client names the
      // notice "<playerName>'s <zone>" whoever receives it. `ownerEcho` only tells the client not to
      // announce it again (the copy sent to the player who caused the reveal, e.g. the viewer's own
      // Duress): the cards are still the revealing player's (ADR-0032). The viewer's own reveals
      // are dropped by the tracker.
      const owner = seat(e.playerIndex);
      if (!owner) return touched;
      // One message per copy: ids pair with names by position when both lists have the same length;
      // otherwise one per name, without an id (a copy count then falls back to 1).
      const names = Array.isArray(e.cardNames) ? e.cardNames : [e.cardName];
      const rawIds: unknown[] = Array.isArray(e.cardIds) ? e.cardIds : [e.cardId];
      const revealed = new Map<string, PublicGameMessage>();
      names.forEach((raw, i) => {
        const card = publicCard(raw);
        if (card === null || isTokenName(card) || revealed.size >= MAX_REVEALED) return;
        const id = rawIds.length === names.length ? cardId(rawIds[i]) : null;
        const key = id === null ? `n${card}` : `#${id}`;
        if (!revealed.has(key))
          revealed.set(key, {
            kind: 'card-public',
            seat: owner,
            card,
            revealed: true,
            ...(id === null ? {} : { id }),
          });
      });
      return [...touched, ...revealed.values()];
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
  [PROTOCOL_CONTRACT.commandZoneKey, 'command'],
];

/** The hand was sent in full: every card named and face up (only ever true for the viewer). */
const handInFull = (hand: unknown, handSize: number | null): hand is Dict[] =>
  Array.isArray(hand) &&
  handSize !== null &&
  hand.length === handSize &&
  hand.every((c) => isDict(c) && c.faceDown !== true && publicCard(c.name) && cardId(c.id) !== null);

const projectOwnCards = (p: Dict, memory: NonCardObjects): PublicGameMessage[] => {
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
    const add = (c: Dict | null, zone: OwnZone) => {
      if (!c || c.ownerId !== s) return;
      const id = cardId(c.id);
      const name = c.faceDown === true ? null : publicCard(c.name);
      const land = isLandCard(c);
      if (id === null || name === null) complete = false;
      else cards.push({ id, name, zone, ...(land === undefined ? {} : { land }) });
    };
    for (const c of player.hand) add(zoneCard(c, 'hand', memory), 'hand');
    for (const holder of players)
      for (const [key, zone] of OWN_ZONES)
        if (Array.isArray(holder[key])) for (const c of holder[key]) add(zoneCard(c, key, memory), zone);
    if (Array.isArray(p.stack)) for (const c of p.stack) add(zoneCard(c, 'stack', memory), 'stack');
    if (cards.length > MAX_OWN_CARDS) continue;
    out.push({ kind: 'own-cards', seat: s, librarySize, handSize: handSize ?? 0, complete, cards });
  }
  return out;
};

/** Cards in public zones by owner (the zone holder when the card names none), face-up cards of decks only. */
const projectBoard = (p: Dict, memory: NonCardObjects): PublicGameMessage[] => {
  // Per owner, one entry per instance id (per name when the state names none).
  const bySeat = new Map<string, Map<string, readonly [name: string, id: number | null]>>();
  const commanders = new Map<string, Set<string>>();
  const add = (c: unknown, key: string, holder: string | null) => {
    const card = zoneCard(c, key, memory);
    const name = card && card.faceDown !== true ? publicCard(card.name) : null;
    const owner = seat(card?.ownerId) ?? holder;
    if (!name || !owner) return;
    if (card?.isCommander === true) commanders.set(owner, (commanders.get(owner) ?? new Set()).add(name));
    const id = cardId(card?.id);
    const cards = bySeat.get(owner) ?? new Map<string, readonly [string, number | null]>();
    if (cards.size < MAX_BOARD) bySeat.set(owner, cards.set(id === null ? `n${name}` : `#${id}`, [name, id]));
  };
  for (const player of Array.isArray(p.players) ? p.players.filter(isDict) : [])
    for (const key of NON_CARD_ZONES)
      if (Array.isArray(player[key])) for (const c of player[key]) add(c, key, seat(player.id));
  if (Array.isArray(p.stack)) for (const c of p.stack) add(c, 'stack', null);
  return [...bySeat].map(([s, byInstance]): PublicGameMessage => {
    const cards = [...byInstance.values()];
    const named = [...(commanders.get(s) ?? [])].slice(0, MAX_COMMANDERS);
    return {
      kind: 'board',
      seat: s,
      cards: cards.map(([name]) => name),
      ...(cards.some(([, id]) => id !== null) ? { ids: cards.map(([, id]) => id) } : {}),
      ...(named.length > 0 ? { commanders: named } : {}),
    };
  });
};

type ScoreMessage = Extract<PublicGameMessage, { kind: 'score' }>;

const projectScore = (p: Dict): ScoreMessage | null => {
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
    // The client's own count: `gamesPlayed`, else the wins (its sideboarding screen does the same).
    gamesPlayed: count(score.gamesPlayed) ?? (wins as number[]).reduce((t, w) => t + w, 0),
    isMatchOver: score.isMatchOver === true,
    // Between games the state stays ACTIVE with the last turn set: sideboarding is no game in progress.
    active: p.status === 'ACTIVE' && p.sideboarding !== true,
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

const intIn = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null;

/**
 * The viewer's own sideboarding prompt (ADR-0025): card names only, in prompt order. A prompt
 * already submitted, a commander swap, or any option without a plain name yields nothing.
 */
export const projectSideboarding = (pa: unknown): PublicGameMessage | null => {
  const contract = PROTOCOL_CONTRACT.sideboardPrompt;
  if (!isDict(pa) || pa.type !== contract.type || pa.contextType !== contract.contextType) return null;
  if (!Array.isArray(pa.cardOptions) || pa.cardOptions.length === 0 || pa.cardOptions.length > MAX_OWN_CARDS)
    return null;
  const state = isDict(pa.sideboardState) ? pa.sideboardState : {};
  if (state.mode === contract.excludedMode || state.self === contract.submittedState) return null;
  const options: string[] = [];
  for (const option of pa.cardOptions) {
    const name = isDict(option) && option.faceDown !== true ? publicCard(option.name) : null;
    if (name === null) return null;
    options.push(name);
  }
  const mainCount = intIn(state.mainCount, 1, options.length) ?? intIn(pa.min, 1, options.length);
  return mainCount === null ? null : { kind: 'sideboarding', options, mainCount };
};

/**
 * The frame's own `viewerSeat` (ADR-0061): a seat (0–7, number or digit) = the viewer plays it; a
 * negative number = the viewer has no seat (spectating); anything else says nothing.
 */
const viewerSeatOf = (frame: Dict): string | 'none' | null => {
  const v = frame[PROTOCOL_CONTRACT.viewerSeatKey];
  if (typeof v === 'number' && Number.isInteger(v)) return v < 0 ? 'none' : v <= 7 ? String(v) : null;
  return seat(v);
};

/** A username or in-game name as the client spells it, bounded (ADR-0063); null when unusable. */
export const MAX_USERNAME = 64;
export const playerName = (v: unknown): string | null => {
  if (typeof v !== 'string') return null;
  const name = v.trim();
  return name.length > 0 && name.length <= MAX_USERNAME ? name : null;
};

/** Each seat's in-game name (ADR-0063); none for a spectator. */
const projectSeatNames = (p: Dict): PublicGameMessage[] => {
  if (!Array.isArray(p.players)) return [];
  const names = p.players
    .filter(isDict)
    .map((player) => ({ seat: seat(player.id), name: playerName(player[PROTOCOL_CONTRACT.playerNameKey]) }))
    .filter((n): n is { seat: string; name: string } => n.seat !== null && n.name !== null)
    .slice(0, 8);
  return names.length > 0 ? [{ kind: 'seat-names', names }] : [];
};

const projectState = (
  p: Dict,
  memory: NonCardObjects,
  guard: ReplayGuard,
  viewer: string | 'none' | null,
): PublicGameMessage[] => {
  learnNonCards(p, memory);
  // The stream's own seat decides; the guessed flags and the hidden hands only when it says nothing.
  const spectator: PublicGameMessage | null =
    viewer === 'none' ? { kind: 'spectator', reason: 'seat' } : viewer === null ? projectSpectator(p) : null;
  const seated: PublicGameMessage[] =
    viewer !== null && viewer !== 'none' ? [{ kind: 'viewer', seat: viewer }] : [];
  const score = projectScore(p);
  if (score) followState(score, guard);
  const format = projectFormat(p);
  const sideboarding = spectator ? null : projectSideboarding(p.pendingAction);
  // Spectator first: the tracker must know before it reads anything else of this state.
  return [
    ...(spectator ? [spectator] : []),
    ...seated,
    ...(score ? [score] : []),
    ...(format ? [format] : []),
    ...(spectator ? [] : projectOwnCards(p, memory)),
    ...(spectator ? [] : projectSeatNames(p)),
    ...(sideboarding ? [sideboarding] : []),
    ...projectBoard(p, memory),
  ];
};

const one = (message: PublicGameMessage | null): FrameProjection =>
  message ? { kind: 'messages', messages: [message] } : IGNORED;

/**
 * Projects one incoming frame of the game socket. Never throws. `memory` = the socket's non-card
 * objects, kept across its frames (a fresh one only knows what this frame says); `guard` = where the
 * match's event stream stands, kept across its sockets (a fresh one drops no replayed event).
 */
export const projectFrame = (
  data: unknown,
  memory: NonCardObjects = new Set(),
  guard: ReplayGuard = replayGuard(),
): FrameProjection => {
  let frame: unknown = data;
  if (typeof data === 'string') {
    // Cheap pre-filter (key-order independent): skip parsing pings, plain deltas and anything not ours.
    const wanted =
      GAME_TYPE.test(data) ||
      STATUS_TYPE.test(data) ||
      (SIDEBOARD_DELTA.test(data) && SIDEBOARD_MARK.test(data));
    if (!wanted) return IGNORED;
    try {
      frame = JSON.parse(data);
    } catch {
      return IGNORED;
    }
  }
  if (!isDict(frame)) return IGNORED;
  if (frame.type !== PROTOCOL_CONTRACT.attachType) return projectObject(frame, memory, guard);
  // A replay bundle (reconnect): its frames in order, each as if received alone. A frame without a
  // protocol version speaks the bundle's (the bundle itself came on a game socket).
  const frames =
    isDict(frame.payload) && Array.isArray(frame.payload.frames)
      ? frame.payload.frames.slice(-MAX_REPLAYED)
      : [];
  const messages: PublicGameMessage[] = [];
  for (const inner of frames) {
    if (!isDict(inner) || inner.type === PROTOCOL_CONTRACT.attachType) continue;
    const version = frame.protocolVersion ?? PROTOCOL_CONTRACT.supportedVersion;
    const p = projectObject({ protocolVersion: version, ...inner }, memory, guard);
    if (p.kind === 'unsupported-protocol') return p;
    if (p.kind === 'messages') messages.push(...p.messages);
  }
  return messages.length > 0 ? { kind: 'messages', messages } : IGNORED;
};

const projectObject = (frame: Dict, memory: NonCardObjects, guard: ReplayGuard): FrameProjection => {
  // A match status carries no protocol version: only its format is ever read.
  if (frame.type === PROTOCOL_CONTRACT.statusType)
    return isDict(frame.payload) ? one(projectFormat(frame.payload)) : IGNORED;
  // The game is gone from the server: its type alone says so, whatever else it carries (ADR-0061).
  if (frame.type === PROTOCOL_CONTRACT.goneType) return one({ kind: 'match-ended', reason: 'gone' });
  const delta = frame.type === PROTOCOL_CONTRACT.sideboardPrompt.deltaType;
  if (!delta && !(PROTOCOL_CONTRACT.messageTypes as readonly unknown[]).includes(frame.type)) return IGNORED;
  if (frame.protocolVersion !== PROTOCOL_CONTRACT.supportedVersion) return { kind: 'unsupported-protocol' };
  if (!isDict(frame.payload)) return IGNORED;
  // A delta: only the sideboarding prompt it may carry, nothing else of it.
  if (delta) return one(projectSideboarding(frame.payload.pendingAction));
  if (frame.type === 'GAME_EVENT' && isReplay(frame.payload, guard)) return IGNORED;
  const messages =
    frame.type === 'GAME_EVENT'
      ? projectEvent(frame.payload, memory)
      : projectState(frame.payload, memory, guard, viewerSeatOf(frame));
  // The match's last state: after its score (which settles what it can), the match is over.
  if (frame.type === PROTOCOL_CONTRACT.overType) messages.push({ kind: 'match-ended', reason: 'over' });
  return messages.length > 0 ? { kind: 'messages', messages } : IGNORED;
};

/** Any game action of the viewer (keep, cast, pass, sideboard…), tested, never parsed (ADR-0060). */
const VIEWER_ACTION = /"type"\s*:\s*"GAME_ACTION"/;

/**
 * Whether an OUTGOING frame is one of the viewer's game actions: proof that this page plays the match
 * it shows (ADR-0060). Only the frame type is tested; nothing of the frame is read or kept.
 */
export const isViewerAction = (data: unknown): boolean =>
  typeof data === 'string' && data.length <= MAX_OUTGOING && VIEWER_ACTION.test(data);

/**
 * Projects one OUTGOING frame of the game socket (ADR-0025): only the viewer's answer to the
 * sideboarding prompt, as option positions; every other action yields null without being parsed.
 * A `DECLINE` is only meaningful while a sideboarding prompt is open: the tracker checks that.
 * Never throws.
 */
export const projectOutgoingFrame = (data: unknown): PublicGameMessage | null => {
  try {
    if (typeof data !== 'string' || data.length > MAX_OUTGOING || !SIDEBOARD_ANSWER.test(data)) return null;
    const frame: unknown = JSON.parse(data);
    const contract = PROTOCOL_CONTRACT.outgoing;
    if (!isDict(frame) || frame.type !== contract.frameType || !isDict(frame.payload)) return null;
    const action = frame.payload;
    if (action.type === contract.decline) return { kind: 'sideboard-submitted', kept: null };
    if (action.type !== contract.submit || !Array.isArray(action.orderedCards)) return null;
    if (action.orderedCards.length === 0 || action.orderedCards.length > MAX_OWN_CARDS) return null;
    const kept = action.orderedCards.map((v) => intIn(v, 0, MAX_OWN_CARDS - 1));
    if (kept.includes(null) || new Set(kept).size !== kept.length) return null;
    return { kind: 'sideboard-submitted', kept: kept as number[] };
  } catch {
    return null;
  }
};
