import * as z from 'zod/mini';
import { FORMATS } from '../schemas/formats.ts';
import { BRIDGE_SOURCE, BRIDGE_VERSION, MAX_OWN_CARDS } from './protocol.ts';

export { BRIDGE_SOURCE, BRIDGE_VERSION };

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

export const PublicGameMessageSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('game-started'), firstSeat: Seat }),
  z.strictObject({ kind: z.literal('hand-kept'), seat: Seat }),
  z.strictObject({
    kind: z.literal('turn-began'),
    seat: Seat,
    turnNumber: z.int().check(z.minimum(1), z.maximum(999)),
  }),
  z.strictObject({
    kind: z.literal('card-public'),
    seat: Seat,
    card: z.string().check(z.trim(), z.minLength(1), z.maxLength(200)),
  }),
  z.strictObject({ kind: z.literal('game-outcome'), winnerSeat: z.nullable(Seat) }),
  z.strictObject({ kind: z.literal('match-format'), format: z.enum(FORMATS) }),
  z.strictObject({
    kind: z.literal('score'),
    gameNumber: Count,
    gamesPerMatch: Count,
    winsBySeat: z.array(Count).check(z.minLength(1), z.maxLength(8)),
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
          zone: z.enum(['hand', 'battlefield', 'graveyard', 'exile', 'stack']),
        }),
      )
      .check(z.maxLength(MAX_OWN_CARDS)),
  }),
  z.strictObject({
    kind: z.literal('library-touched'),
    seat: Seat,
    reason: z.enum(['to-library', 'revealed']),
    fromZone: z.nullable(z.literal('Hand')),
    cardIds: z.array(CardId).check(z.maxLength(20)),
  }),
]);

const BridgeCardEntry = z.strictObject({
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(200)),
  count: z.int().check(z.minimum(1), z.maximum(250)),
});

/** Most decks one deck-library message may carry. */
export const MAX_LIBRARY_DECKS = 200;

/**
 * One of the viewer's OWN saved decks (ADR-0022): only the deck's id on the client, title, format,
 * folder and public card names with counts. Never owners, user ids, tokens, sharing or timestamps.
 */
export const BridgeExternalDeckSchema = z.strictObject({
  id: z.string().check(z.minLength(1), z.maxLength(128)),
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(120)),
  format: z.enum(FORMATS),
  folder: z.nullable(z.string().check(z.trim(), z.minLength(1), z.maxLength(80))),
  mainboard: z.array(BridgeCardEntry).check(z.minLength(1), z.maxLength(250)),
  sideboard: z.array(BridgeCardEntry).check(z.maxLength(30)),
});
export type BridgeExternalDeck = z.infer<typeof BridgeExternalDeckSchema>;

export const BridgeEnvelopeSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    source: z.literal(BRIDGE_SOURCE),
    version: z.literal(BRIDGE_VERSION),
    kind: z.literal('messages'),
    messages: z.array(PublicGameMessageSchema).check(z.minLength(1), z.maxLength(20)),
  }),
  z.strictObject({
    source: z.literal(BRIDGE_SOURCE),
    version: z.literal(BRIDGE_VERSION),
    kind: z.literal('unsupported-protocol'),
  }),
  /**
   * The viewer's saved decks, when the client loads them. Posted only by the deck-library capture,
   * which stays off until the client's deck traffic is mapped (ADR-0022): nothing posts it today.
   */
  z.strictObject({
    source: z.literal(BRIDGE_SOURCE),
    version: z.literal(BRIDGE_VERSION),
    kind: z.literal('deck-library'),
    decks: z.array(BridgeExternalDeckSchema).check(z.maxLength(MAX_LIBRARY_DECKS)),
  }),
]);
export type BridgeEnvelope = z.infer<typeof BridgeEnvelopeSchema>;
