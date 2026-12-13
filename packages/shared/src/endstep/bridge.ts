import * as z from 'zod/mini';
import { BRIDGE_SOURCE, BRIDGE_VERSION } from './protocol.ts';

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

export const PublicGameMessageSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('game-started'), firstSeat: Seat }),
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
]);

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
]);
export type BridgeEnvelope = z.infer<typeof BridgeEnvelopeSchema>;
