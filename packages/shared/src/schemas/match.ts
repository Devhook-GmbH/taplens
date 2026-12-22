import * as z from 'zod/mini';
import { CardEntrySchema, CardNameSchema, FormatSchema } from './card.ts';
import { DeckIdSchema } from './deck.ts';

export const GameResultSchema = z.enum(['win', 'loss', 'draw']);
export type GameResult = z.infer<typeof GameResultSchema>;

export const SideboardPlanSchema = z.strictObject({
  in: z.array(CardEntrySchema).check(z.maxLength(30)),
  out: z.array(CardEntrySchema).check(z.maxLength(30)),
});
export type SideboardPlan = z.infer<typeof SideboardPlanSchema>;

/** Largest opening hand (and mulligan count) a game can record. */
export const MAX_OPENING_HAND = 20;

export const GameSchema = z.strictObject({
  number: z.number().check(z.int(), z.gte(1), z.lte(5)),
  onThePlay: z.boolean(),
  result: z.optional(GameResultSchema),
  opponentCardsSeen: z.array(CardNameSchema).check(z.maxLength(200)),
  sideboardPlan: z.optional(SideboardPlanSchema),
  /** The player's OWN cards seen in this game (most copies at once), for deck recognition. Local only. */
  ownCardsSeen: z.optional(z.array(CardEntrySchema).check(z.maxLength(250))),
  /**
   * The player's OWN opening hand as kept (after the London mulligan bottom), for the deck deep dive
   * (ADR-0058). Absent = not observed (game joined late, older version). Local only.
   */
  openingHand: z.optional(z.array(CardEntrySchema).check(z.maxLength(MAX_OPENING_HAND))),
  /** Mulligans the player took before keeping, as the game client counts them. Local only. */
  mulligans: z.optional(z.number().check(z.int(), z.gte(0), z.lte(MAX_OPENING_HAND))),
  /**
   * The player's OWN cards that were in their hand from the opening hand on (drawn, or put into the
   * hand), most copies at once; never a hand mulliganed away. Recorded only with `openingHand`.
   * Local only.
   */
  ownCardsInHand: z.optional(z.array(CardEntrySchema).check(z.maxLength(250))),
});
export type Game = z.infer<typeof GameSchema>;

/** How the match format was established (format-detection.ts); 'user' = corrected by the player. */
export const FormatSourceSchema = z.enum(['protocol', 'deck-size', 'legality', 'archetype', 'deck', 'user']);

/** How the match was linked to a deck: the active deck, recognised, newly catalogued, or the player. */
export const DeckLinkSchema = z.enum(['manual', 'exact', 'variant', 'detected', 'user']);
export type DeckLink = z.infer<typeof DeckLinkSchema>;

/** Longest note kept on a match (a quick takeaway, not a report). */
export const MAX_MATCH_NOTE_LENGTH = 280;

export const MatchSchema = z.strictObject({
  id: z.uuid(),
  startedAt: z.iso.datetime(),
  endedAt: z.optional(z.iso.datetime()),
  format: FormatSchema,
  deckId: z.optional(DeckIdSchema),
  /** Archetype confirmed by the user at the end of the match (or best estimate). */
  opponentArchetypeId: z.optional(z.string().check(z.minLength(1))),
  games: z.array(GameSchema).check(z.maxLength(5)),
  result: z.optional(GameResultSchema),
  formatSource: z.optional(FormatSourceSchema),
  deckLink: z.optional(DeckLinkSchema),
  /** The deck revision (card diff) the player was on; absent = the deck as saved. */
  deckRevisionId: z.optional(z.uuid()),
  /**
   * The player's own short note on the match ("kept a 1-lander, punished"). Local only: never part
   * of telemetry, diagnostics or bug reports; travels only in the player's backup and cloud sync.
   */
  note: z.optional(z.string().check(z.minLength(1), z.maxLength(MAX_MATCH_NOTE_LENGTH))),
  /**
   * Played against one of the client's bots (practice): kept in the history, never counted in win
   * rates, matchups or telemetry (ADR-0060). Absent = a human opponent, or not known.
   */
  vsBot: z.optional(z.literal(true)),
  /** Ranked (true) or casual (false), as the client's match details say (ADR-0062); absent = unknown. */
  ranked: z.optional(z.boolean()),
  /*
   * Device only (ADR-0063): never synced, never in telemetry, diagnostics or bug reports
   * (device-only.ts); `opponentKey` never in backups either.
   */
  /** The client's id of the match (its match details). */
  endstepMatchId: z.optional(z.string().check(z.regex(/^[0-9a-f-]{36}$/))),
  /** The client's id of the history row the match was imported from (another id than the match's). */
  endstepHistoryId: z.optional(z.string().check(z.minLength(1), z.maxLength(128))),
  /** HMAC of the opponent's username with this device's key: never the name itself. */
  opponentKey: z.optional(z.string().check(z.regex(/^[A-Za-z0-9_-]{22}$/))),
  /** The player's own ladder standing at the start of a ranked match. */
  rating: z.optional(
    z.strictObject({
      rating: z.number().check(z.gte(0), z.lte(100_000)),
      rank: z.optional(z.number().check(z.int(), z.gte(1))),
      provisional: z.optional(z.boolean()),
    }),
  ),
  /** 'history' = imported from the client's match history: no games, results only (ADR-0063). */
  origin: z.optional(z.literal('history')),
});
export type Match = z.infer<typeof MatchSchema>;

const GameNumberSchema = z.number().check(z.int(), z.gte(1), z.lte(5));

/**
 * A match in progress (ADR-0060), as the background keeps it for the tab playing it: the session
 * (`SessionSnapshot`, match-session.ts), the viewer's main deck of each game the client showed, and the
 * opponent archetype set during the match. Local only: never synced, exported or sent; dropped once the
 * match is saved. Validated whenever it is read back.
 */
export const MatchDraftSchema = z.strictObject({
  session: z.strictObject({
    match: MatchSchema,
    gameOpen: z.boolean(),
    winsNeeded: z.number().check(z.int(), z.gte(1), z.lte(5)),
    offset: z.nullable(
      z.strictObject({
        wins: z.number().check(z.int(), z.gte(-99), z.lte(99)),
        losses: z.number().check(z.int(), z.gte(-99), z.lte(99)),
      }),
    ),
    pendingPlans: z.array(z.tuple([GameNumberSchema, SideboardPlanSchema])).check(z.maxLength(5)),
  }),
  mains: z
    .array(z.tuple([GameNumberSchema, z.array(CardEntrySchema).check(z.maxLength(250))]))
    .check(z.maxLength(5)),
  chosen: z.optional(z.string().check(z.minLength(1), z.maxLength(80))),
});
export type MatchDraft = z.infer<typeof MatchDraftSchema>;
