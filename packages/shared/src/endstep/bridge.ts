import * as z from 'zod/mini';
import { FORMATS } from '../schemas/formats.ts';
import {
  BridgeDeckIndexEntrySchema,
  BridgeExternalDeckSchema,
  MAX_DECK_READS,
  MAX_LIBRARY_DECKS,
} from './deck-library.ts';
import { MAX_HISTORY_ROWS } from './history-projection.ts';
import {
  BRIDGE_SOURCE,
  BRIDGE_VERSION,
  MAX_BOARD,
  MAX_BRIDGE_MESSAGES,
  MAX_COMMANDERS,
  MAX_OWN_CARDS,
  TAP_HELLO_KIND,
  TAP_READY_KIND,
} from './protocol.ts';

export {
  type BridgeDeckIndexEntry,
  BridgeDeckIndexEntrySchema,
  type BridgeExternalDeck,
  BridgeExternalDeckSchema,
  MAX_DECK_READS,
  MAX_LIBRARY_DECKS,
} from './deck-library.ts';
export { BRIDGE_SOURCE, BRIDGE_VERSION, TAP_HELLO_KIND, TAP_READY_KIND };

/**
 * The bridge between the MAIN-world tap and the isolated content script (window.postMessage).
 * Re-validated here with strict schemas: unknown keys are rejected, sizes are bounded. Only the
 * endstep.cc page itself could forge such a message (same window); the worst it could do is shape
 * the local history of the person playing on that page, never reach the extension's storage keys,
 * network or other sites.
 */

const Seat = z.string().check(z.regex(/^[0-7]$/));
const Count = z.int().check(z.minimum(0), z.maximum(99));
const CardId = z.int().check(z.minimum(0), z.maximum(1_000_000));
/** An opening hand size or a mulligan count (protocol.ts MAX_HAND). */
const HandCount = z.int().check(z.minimum(0), z.maximum(20));
const CardName = z.string().check(z.trim(), z.minLength(1), z.maxLength(200));
const IsoDate = z.iso.datetime();
/** A username or in-game name (ADR-0063, device only). */
const Username = z.string().check(z.trim(), z.minLength(1), z.maxLength(64));
const GamesWon = z.int().check(z.minimum(0), z.maximum(9));
/** One row of the player's history (history-projection.ts), re-validated. */
export const HistoryRowSchema = z.strictObject({
  id: z.string().check(z.minLength(1), z.maxLength(128)),
  startedAt: IsoDate,
  endedAt: z.optional(IsoDate),
  result: z.enum(['win', 'loss', 'draw']),
  format: z.enum(FORMATS),
  ranked: z.boolean(),
  won: z.optional(GamesWon),
  lost: z.optional(GamesWon),
  clientDeckId: z.optional(z.string().check(z.regex(/^[0-9a-f-]{36}$/))),
  opponent: z.optional(Username),
});

export const PublicGameMessageSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('game-started'), firstSeat: Seat }),
  z.strictObject({ kind: z.literal('hand-kept'), seat: Seat, handSize: z.optional(HandCount) }),
  z.strictObject({ kind: z.literal('hand-settled'), seat: Seat, handSize: HandCount, mulligans: HandCount }),
  z.strictObject({
    kind: z.literal('turn-began'),
    seat: Seat,
    turnNumber: z.int().check(z.minimum(1), z.maximum(999)),
  }),
  z.strictObject({
    kind: z.literal('card-public'),
    seat: Seat,
    card: z.string().check(z.trim(), z.minLength(1), z.maxLength(200)),
    revealed: z.optional(z.literal(true)),
    id: z.optional(CardId),
  }),
  z.strictObject({
    kind: z.literal('board'),
    seat: Seat,
    cards: z.array(CardName).check(z.minLength(1), z.maxLength(MAX_BOARD)),
    ids: z.optional(z.array(z.nullable(CardId)).check(z.maxLength(MAX_BOARD))),
    commanders: z.optional(z.array(CardName).check(z.maxLength(MAX_COMMANDERS))),
  }),
  z.strictObject({ kind: z.literal('game-outcome'), winnerSeat: z.nullable(Seat) }),
  z.strictObject({ kind: z.literal('spectator'), reason: z.enum(['seat', 'flag', 'hidden-hands']) }),
  z.strictObject({ kind: z.literal('viewer'), seat: Seat }),
  z.strictObject({
    kind: z.literal('match-identity'),
    id: z.optional(z.string().check(z.regex(/^[0-9a-f-]{36}$/))),
    participants: z.array(z.strictObject({ name: Username, bot: z.boolean() })).check(z.maxLength(8)),
  }),
  z.strictObject({
    kind: z.literal('seat-names'),
    names: z.array(z.strictObject({ seat: Seat, name: Username })).check(z.minLength(1), z.maxLength(8)),
  }),
  z.strictObject({ kind: z.literal('match-ended'), reason: z.enum(['over', 'gone']) }),
  z.strictObject({ kind: z.literal('match-format'), format: z.enum(FORMATS) }),
  z.strictObject({ kind: z.literal('match-players'), vsBot: z.boolean() }),
  z.strictObject({
    kind: z.literal('match-setup'),
    gamesPerMatch: z.optional(z.int().check(z.minimum(1), z.maximum(5))),
    ranked: z.optional(z.boolean()),
  }),
  z.strictObject({ kind: z.literal('viewer-acted') }),
  z.strictObject({
    kind: z.literal('score'),
    gameNumber: Count,
    gamesPerMatch: Count,
    winsBySeat: z.array(Count).check(z.minLength(1), z.maxLength(8)),
    gamesPlayed: z.optional(Count),
    isMatchOver: z.boolean(),
    active: z.boolean(),
    turnNumber: z.nullable(z.int().check(z.minimum(0), z.maximum(999))),
    activeSeat: z.nullable(Seat),
  }),
  z.strictObject({
    kind: z.literal('own-cards'),
    seat: Seat,
    librarySize: z.int().check(z.minimum(0), z.maximum(MAX_OWN_CARDS)),
    handSize: Count,
    complete: z.boolean(),
    cards: z
      .array(
        z.strictObject({
          id: CardId,
          name: z.string().check(z.trim(), z.minLength(1), z.maxLength(200)),
          zone: z.enum(['hand', 'battlefield', 'graveyard', 'exile', 'stack', 'command']),
          land: z.optional(z.boolean()),
        }),
      )
      .check(z.maxLength(MAX_OWN_CARDS)),
  }),
  z.strictObject({
    kind: z.literal('own-decklist'),
    mainboard: z
      .array(z.strictObject({ name: CardName, count: z.int().check(z.minimum(1), z.maximum(MAX_OWN_CARDS)) }))
      .check(z.minLength(1), z.maxLength(MAX_OWN_CARDS)),
  }),
  z
    .strictObject({
      kind: z.literal('sideboarding'),
      options: z.array(CardName).check(z.minLength(1), z.maxLength(MAX_OWN_CARDS)),
      mainCount: z.int().check(z.minimum(1), z.maximum(MAX_OWN_CARDS)),
    })
    .check(z.refine((m) => m.mainCount <= m.options.length, { message: 'mainCount beyond the options' })),
  z.strictObject({
    kind: z.literal('sideboard-submitted'),
    kept: z.nullable(
      z
        .array(z.int().check(z.minimum(0), z.maximum(MAX_OWN_CARDS - 1)))
        .check(z.minLength(1), z.maxLength(MAX_OWN_CARDS)),
    ),
  }),
  z.strictObject({
    kind: z.literal('library-touched'),
    seat: Seat,
    reason: z.enum(['to-library', 'revealed']),
    fromZone: z.nullable(z.literal('Hand')),
    cardIds: z.array(CardId).check(z.maxLength(20)),
  }),
]);

export const BridgeEnvelopeSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    source: z.literal(BRIDGE_SOURCE),
    version: z.literal(BRIDGE_VERSION),
    kind: z.literal('messages'),
    messages: z.array(PublicGameMessageSchema).check(z.minLength(1), z.maxLength(MAX_BRIDGE_MESSAGES)),
  }),
  z.strictObject({
    source: z.literal(BRIDGE_SOURCE),
    version: z.literal(BRIDGE_VERSION),
    kind: z.literal('unsupported-protocol'),
  }),
  /** The tap runs in this page and reports the viewer's own actions (ADR-0060). */
  z.strictObject({
    source: z.literal(BRIDGE_SOURCE),
    version: z.literal(BRIDGE_VERSION),
    kind: z.literal(TAP_READY_KIND),
  }),
  /**
   * The viewer's saved decks, when the client loads one (ADR-0022, ADR-0025): posted by the fetch tap
   * after the deck-library projection.
   */
  z.strictObject({
    source: z.literal(BRIDGE_SOURCE),
    version: z.literal(BRIDGE_VERSION),
    kind: z.literal('deck-library'),
    decks: z.array(BridgeExternalDeckSchema).check(z.maxLength(MAX_LIBRARY_DECKS)),
  }),
  /** The viewer's own deck selected to play (seat, queue, quick-play): its client id (ADR-0030). */
  z.strictObject({
    source: z.literal(BRIDGE_SOURCE),
    version: z.literal(BRIDGE_VERSION),
    kind: z.literal('deck-selected'),
    id: z.string().check(z.regex(/^[0-9a-f-]{36}$/)),
  }),
  /** A page of the player's match history, during an import they started (ADR-0063). */
  z.strictObject({
    source: z.literal(BRIDGE_SOURCE),
    version: z.literal(BRIDGE_VERSION),
    kind: z.literal('history-page'),
    rows: z.array(HistoryRowSchema).check(z.maxLength(MAX_HISTORY_ROWS)),
    next: z.nullable(z.string().check(z.minLength(1), z.maxLength(200))),
  }),
  /** The player's own ladder standing, per format, numbers only (ADR-0063). */
  z.strictObject({
    source: z.literal(BRIDGE_SOURCE),
    version: z.literal(BRIDGE_VERSION),
    kind: z.literal('ladders'),
    ladders: z
      .array(
        z.strictObject({
          format: z.enum(FORMATS),
          rating: z.number().check(z.gte(0), z.lte(100_000)),
          rank: z.optional(z.int().check(z.minimum(1))),
          provisional: z.optional(z.boolean()),
        }),
      )
      .check(z.maxLength(20)),
  }),
  /** The viewer's deck list without cards (ADR-0026): which saved decks exist on the client. */
  z.strictObject({
    source: z.literal(BRIDGE_SOURCE),
    version: z.literal(BRIDGE_VERSION),
    kind: z.literal('deck-index'),
    decks: z.array(BridgeDeckIndexEntrySchema).check(z.maxLength(MAX_LIBRARY_DECKS)),
  }),
]);

/** The other direction (ADR-0063): the isolated script asks the tap for the next history page. */
export const HISTORY_NEXT_KIND = 'history-next';
/** The other direction (ADR-0063): the isolated script asks the tap for the player's own standing. */
export const READ_RATING_KIND = 'read-rating';

/**
 * The other direction (ADR-0026): the isolated script asks the tap to read these saved decks in full
 * (new or changed ones of the last deck list). Parsed in the page by `readDecksRequest` (no Zod).
 */
export const READ_DECKS_KIND = 'read-decks';
export const ReadDecksRequestSchema = z.strictObject({
  source: z.literal(BRIDGE_SOURCE),
  version: z.literal(BRIDGE_VERSION),
  kind: z.literal(READ_DECKS_KIND),
  ids: z
    .array(z.string().check(z.regex(/^[0-9a-f-]{36}$/)))
    .check(z.minLength(1), z.maxLength(MAX_DECK_READS)),
});
export type BridgeEnvelope = z.infer<typeof BridgeEnvelopeSchema>;
