import { cardKey } from '../metagame/card-key.ts';
import type { CardEntry, Format } from '../schemas/card.ts';
import { isFormat } from '../schemas/formats.ts';
import {
  type DeckLink,
  type Game,
  type GameResult,
  MAX_OPENING_HAND,
  type Match,
  type SideboardPlan,
} from '../schemas/match.ts';

/**
 * What the detector reports about the game client, already translated from the DOM. Only PUBLIC
 * game information ever appears here (endstep.cc terms: no tool may reveal hidden information):
 * cards the opponent revealed or played, never their hand or library.
 */
export type MatchObservation =
  | {
      readonly type: 'game-started';
      readonly onThePlay: boolean;
      readonly format?: Format;
      /** Games per match (1, 3, 5…), when the client says; otherwise `winsNeeded` from the deps. */
      readonly bestOf?: number;
      /**
       * The client's number of this game (its match score), when known: games the session never saw
       * open (a game 1 conceded before its first turn) are skipped, never renumbered (ADR-0053).
       */
      readonly number?: number;
    }
  | { readonly type: 'opponent-card-seen'; readonly name: string }
  /** The match format, from the client (protocol) or the deck size (format-detection.ts). */
  | { readonly type: 'format'; readonly format: Format; readonly source: 'protocol' | 'deck-size' }
  /**
   * The player's OWN cards seen in the current game (most copies at once per name), for own-deck
   * recognition. Local only: never part of telemetry.
   */
  | { readonly type: 'own-cards'; readonly cards: readonly CardEntry[] }
  /** The player's OWN opening hand as kept (after the mulligan bottom), for the deck deep dive. Local only. */
  | { readonly type: 'opening-hand'; readonly cards: readonly CardEntry[] }
  /** Mulligans the player took before keeping this game's hand (the client's count). */
  | { readonly type: 'mulligans'; readonly count: number }
  /** The player's OWN cards in hand since the opening hand (drawn or put there). Local only. */
  | { readonly type: 'own-cards-in-hand'; readonly cards: readonly CardEntry[] }
  /**
   * The deck the player plays in this match, as the game client registered it and the background
   * reconciled it with the saved decks (ADR-0025); wins over recognition when the match is saved.
   */
  | {
      readonly type: 'deck';
      readonly deckId: string;
      readonly link: DeckLink;
      readonly revisionId?: string;
    }
  /** The player's real sideboarding before a game (cards in / out against game 1's main deck). */
  | { readonly type: 'sideboard'; readonly gameNumber: number; readonly plan: SideboardPlan }
  | { readonly type: 'game-ended'; readonly result: GameResult }
  /**
   * The client's running match score from the player's side (ADR-0031): games won and lost so far,
   * and whether the client says the match is over. Settles games whose outcome was never observed.
   */
  | { readonly type: 'score'; readonly wins: number; readonly losses: number; readonly over: boolean }
  /**
   * Whether a bot sits at the table (the client's match details, ADR-0060): a practice match is kept
   * but flagged, and never counted in win rates.
   */
  | { readonly type: 'players'; readonly vsBot: boolean }
  /** Games per match from the client's match details (ADR-0061), when its stream says no score. */
  | { readonly type: 'best-of'; readonly games: number }
  /** Ranked or casual, from the client's match details (ADR-0062). */
  | { readonly type: 'ranked'; readonly ranked: boolean }
  /**
   * Device-only facts of the match (ADR-0063): the client's id of it, the keyed fingerprint of the
   * opponent, the player's own rating at its start. Said before or during the match.
   */
  | {
      readonly type: 'device-facts';
      readonly facts: Partial<Pick<Match, 'endstepMatchId' | 'opponentKey' | 'rating'>>;
    }
  /** The player left the match screen (navigation, concession, closed tab). */
  | { readonly type: 'left' };

export interface MatchSessionDeps {
  readonly now: () => Date;
  readonly newId: () => string;
  /** Games needed to win the match (best of three ⇒ 2). */
  readonly winsNeeded?: number;
}

export type SessionEvent =
  /** A match finished (decided, or left after at least one finished game): persist it. */
  | { readonly type: 'match-completed'; readonly match: Match }
  /** A match was left before any game finished: nothing worth saving. */
  | { readonly type: 'match-discarded' };

/**
 * A match in progress as it stands (ADR-0060): what a reloaded page, a script injected again after an
 * update or another tab needs to continue it. Local only, never sent anywhere.
 */
export interface SessionSnapshot {
  readonly match: Match;
  readonly gameOpen: boolean;
  readonly winsNeeded: number;
  readonly offset: { readonly wins: number; readonly losses: number } | null;
  readonly pendingPlans: ReadonlyArray<readonly [number, SideboardPlan]>;
}

/** The client's running score from the viewer's side, as a page that joins the match reads it first. */
export interface ClientScore {
  readonly wins: number;
  readonly losses: number;
  readonly gamesPlayed: number;
  readonly gamesPerMatch: number;
  readonly active: boolean;
  readonly turnNumber: number | null;
}

/** A snapshot with no game decided yet continues only the very same first game, this recently. */
export const FIRST_GAME_RESUME_MS = 10 * 60_000;

/**
 * Whether the match the client shows now is the one of `snapshot` (ADR-0060), from its score alone:
 * no id of the match is kept. Every game decided in the snapshot must be in the client's score, with
 * the same number of games to win. Without any decided game, only a first game still under way, and a
 * recent snapshot, are taken for the same match. A new match (score back to 0–0) never is.
 */
export const continuesSnapshot = (snapshot: SessionSnapshot, score: ClientScore, ageMs: number): boolean => {
  const results = snapshot.match.games.map((g) => g.result);
  const wins = results.filter((r) => r === 'win').length;
  const losses = results.filter((r) => r === 'loss').length;
  const decided = results.filter((r) => r !== undefined).length;
  if (score.gamesPerMatch > 0 && Math.floor(score.gamesPerMatch / 2) + 1 !== snapshot.winsNeeded)
    return false;
  if (score.wins < wins || score.losses < losses || score.gamesPlayed < decided) return false;
  if (decided > 0) return true;
  return (
    ageMs <= FIRST_GAME_RESUME_MS &&
    score.gamesPlayed === 0 &&
    score.active &&
    (score.turnNumber ?? 0) >= 1 &&
    snapshot.match.games.length === 1
  );
};

/** A match's result from its decided games: the side with more wins, else a draw. */
const resultOfGames = (games: readonly { readonly result?: GameResult | undefined }[]): GameResult => {
  const wins = games.filter((g) => g.result === 'win').length;
  const losses = games.filter((g) => g.result === 'loss').length;
  return wins > losses ? 'win' : losses > wins ? 'loss' : 'draw';
};

const MAX_GAMES = 5;
const MAX_CARDS_PER_GAME = 200;
const isBestOf = (games: number | undefined): games is number =>
  games !== undefined && Number.isInteger(games) && games >= 1 && games <= MAX_GAMES;
const MAX_OWN_CARDS = 250;

/** Bounded merge of card entries: per name, the most copies seen at once (names trimmed, invalid dropped). */
const mergeMostCopies = (
  current: readonly CardEntry[] | undefined,
  cards: readonly CardEntry[],
  maxNames: number,
): CardEntry[] => {
  const seen = new Map((current ?? []).map((e) => [e.name, e.count]));
  for (const { name, count } of cards) {
    const clean = name.trim();
    if (clean.length === 0 || clean.length > 200 || !Number.isInteger(count) || count < 1) continue;
    if (!seen.has(clean) && seen.size >= maxNames) continue;
    seen.set(clean, Math.min(Math.max(seen.get(clean) ?? 0, count), 250));
  }
  return [...seen].map(([name, count]) => ({ name, count }));
};
const SOURCE_RANK = { 'deck-size': 1, protocol: 2 } as const;

/**
 * Pure state machine: observations in, a schema-valid `Match` out. No DOM, no I/O, no clock of
 * its own (injected), so the lifecycle is deterministic and unit-tested independently of the
 * third-party markup. Out-of-order or duplicated observations are tolerated, never thrown.
 */
export class MatchSession {
  private match: Match | null = null;
  private gameOpen = false;
  private winsNeeded: number;
  /** A format seen before the match object exists (applied when it starts). */
  private pendingFormat: { format: Format; source: 'protocol' | 'deck-size' } | null = null;
  /** The deck link seen before the match object exists (applied when it starts). */
  private pendingDeck: Extract<MatchObservation, { type: 'deck' }> | null = null;
  /** Whether a bot sits at the table, said before the match object exists (applied when it starts). */
  private pendingVsBot: boolean | null = null;
  /** Games per match said before the match object exists (a game start without its own count). */
  private pendingBestOf: number | null = null;
  /** Ranked or casual, said before the match object exists. */
  private pendingRanked: boolean | null = null;
  /** Device-only facts said before the match object exists (ADR-0063). */
  private pendingFacts: Partial<Pick<Match, 'endstepMatchId' | 'opponentKey' | 'rating'>> = {};
  /** Sideboard plans for games not started yet, by game number. */
  private pendingPlans = new Map<number, SideboardPlan>();
  /** Client score minus the games seen decided here, when they last agreed (null: no score yet). */
  private offset: { wins: number; losses: number } | null = null;

  constructor(private readonly deps: MatchSessionDeps) {
    this.winsNeeded = deps.winsNeeded ?? 2;
  }

  /** True between a game's start and its end. */
  get gameInProgress(): boolean {
    return this.gameOpen;
  }

  /** The match in progress (a copy), or null between matches. */
  get current(): Match | null {
    return this.match ? structuredClone(this.match) : null;
  }

  /** The match in progress as it stands, to continue it elsewhere (ADR-0060); null between matches. */
  snapshot(): SessionSnapshot | null {
    if (!this.match) return null;
    return structuredClone({
      match: this.match,
      gameOpen: this.gameOpen,
      winsNeeded: this.winsNeeded,
      offset: this.offset,
      pendingPlans: [...this.pendingPlans],
    });
  }

  /**
   * Continues a match from its snapshot (a reloaded page, ADR-0060): whatever this session held is
   * replaced, including anything said for a match not started yet (the snapshot's match has it).
   */
  resume(snapshot: SessionSnapshot): void {
    const copy = structuredClone(snapshot);
    this.reset();
    this.match = copy.match;
    this.gameOpen = copy.gameOpen;
    this.winsNeeded = copy.winsNeeded;
    this.offset = copy.offset;
    this.pendingPlans = new Map(copy.pendingPlans.map(([n, plan]) => [n, plan]));
  }

  /**
   * Forgets the match in progress without a trace and without an event (spectator mode: the
   * viewer was never one of the players, so there is nothing to save or discard).
   */
  abandon(): void {
    this.reset();
  }

  observe(observation: MatchObservation): SessionEvent | null {
    switch (observation.type) {
      case 'game-started':
        return this.startGame(
          observation.onThePlay,
          observation.format,
          observation.bestOf,
          observation.number,
        );
      case 'opponent-card-seen':
        this.recordCard(observation.name);
        return null;
      case 'format':
        this.recordFormat(observation.format, observation.source);
        return null;
      case 'own-cards':
        this.recordOwnCards(observation.cards);
        return null;
      case 'opening-hand':
        this.recordOpeningHand(observation.cards);
        return null;
      case 'mulligans':
        this.recordMulligans(observation.count);
        return null;
      case 'own-cards-in-hand':
        this.recordInHand(observation.cards);
        return null;
      case 'deck':
        this.recordDeck(observation);
        return null;
      case 'sideboard':
        this.recordPlan(observation.gameNumber, observation.plan);
        return null;
      case 'game-ended':
        return this.endGame(observation.result);
      case 'score':
        return this.recordScore(observation.wins, observation.losses, observation.over);
      case 'players':
        this.recordPlayers(observation.vsBot);
        return null;
      case 'best-of':
        return this.recordBestOf(observation.games);
      case 'ranked':
        if (this.match) this.match.ranked = observation.ranked;
        else this.pendingRanked = observation.ranked;
        return null;
      case 'device-facts':
        if (this.match) Object.assign(this.match, observation.facts);
        else this.pendingFacts = { ...this.pendingFacts, ...observation.facts };
        return null;
      case 'left':
        return this.leave();
    }
  }

  private startGame(
    onThePlay: boolean,
    format: Format | undefined,
    bestOf: number | undefined,
    clientNumber?: number,
  ): SessionEvent | null {
    if (!this.match) {
      const games = isBestOf(bestOf) ? bestOf : this.pendingBestOf;
      this.pendingBestOf = null;
      this.winsNeeded = games === null ? (this.deps.winsNeeded ?? 2) : Math.floor(games / 2) + 1;
      this.match = {
        id: this.deps.newId(),
        startedAt: this.deps.now().toISOString(),
        format: isFormat(format) ? format : 'other',
        games: [],
      };
      const pending = this.pendingFormat;
      this.pendingFormat = null;
      if (pending) this.recordFormat(pending.format, pending.source);
      const deck = this.pendingDeck;
      this.pendingDeck = null;
      if (deck) this.recordDeck(deck);
      const vsBot = this.pendingVsBot;
      this.pendingVsBot = null;
      if (vsBot !== null) this.recordPlayers(vsBot);
      if (this.pendingRanked !== null) this.match.ranked = this.pendingRanked;
      this.pendingRanked = null;
      Object.assign(this.match, this.pendingFacts);
      this.pendingFacts = {};
    }
    const games = this.match.games;
    const last = games.at(-1);
    // The client's game already open (opened from a state, then its start event): the same game, whose
    // start event tells who plays first.
    if (this.gameOpen && last && clientNumber !== undefined && last.number >= clientNumber) {
      last.onThePlay = onThePlay;
      return null;
    }
    // A new game while the previous one never ended: keep it, unfinished (no result).
    const number = Math.max(clientNumber ?? 0, (last?.number ?? 0) + 1);
    if (games.length >= MAX_GAMES || number > MAX_GAMES) return this.finish();
    const plan = this.pendingPlans.get(number);
    this.pendingPlans.delete(number);
    games.push({ number, onThePlay, opponentCardsSeen: [], ...(plan ? { sideboardPlan: plan } : {}) });
    this.gameOpen = true;
    return null;
  }

  private recordCard(rawName: string): void {
    const game = this.gameOpen ? this.match?.games.at(-1) : undefined;
    const name = rawName.trim();
    if (!game || name.length === 0 || name.length > 200) return;
    // One entry per card, however the client spells it (a reveal may name both faces, a cast one).
    const key = cardKey(name);
    if (game.opponentCardsSeen.some((seen) => cardKey(seen) === key)) return;
    if (game.opponentCardsSeen.length >= MAX_CARDS_PER_GAME) return;
    game.opponentCardsSeen.push(name);
  }

  private recordFormat(format: Format, source: 'protocol' | 'deck-size'): void {
    // 'other' from the client is an answer (a game we have no format for, ADR-0061): it holds against
    // the deck size. From anywhere else it says nothing.
    if (!isFormat(format) || (format === 'other' && source !== 'protocol')) return;
    if (!this.match) {
      if (!this.pendingFormat || SOURCE_RANK[source] >= SOURCE_RANK[this.pendingFormat.source])
        this.pendingFormat = { format, source };
      return;
    }
    const current = this.match.formatSource;
    const rank = current === 'protocol' || current === 'deck-size' ? SOURCE_RANK[current] : 0;
    if (this.match.format !== 'other' && rank === 0) return; // reported at game start: keep it
    if (SOURCE_RANK[source] < rank) return;
    this.match.format = format;
    this.match.formatSource = source;
  }

  private recordDeck(observation: Extract<MatchObservation, { type: 'deck' }>): void {
    if (observation.deckId.length === 0) return;
    if (!this.match) {
      this.pendingDeck = observation;
      return;
    }
    const { deckRevisionId: _old, ...rest } = this.match;
    this.match = {
      ...rest,
      deckId: observation.deckId,
      deckLink: observation.link,
      ...(observation.revisionId === undefined ? {} : { deckRevisionId: observation.revisionId }),
    };
  }

  /** The client's games per match: a Bo1 then ends with its game (ADR-0061). */
  private recordBestOf(games: number): SessionEvent | null {
    if (!isBestOf(games)) return null;
    if (!this.match) {
      this.pendingBestOf = games;
      return null;
    }
    this.winsNeeded = Math.floor(games / 2) + 1;
    const { wins, losses } = this.tally();
    return !this.gameOpen && (wins >= this.winsNeeded || losses >= this.winsNeeded) ? this.finish() : null;
  }

  private recordPlayers(vsBot: boolean): void {
    if (!this.match) {
      this.pendingVsBot = vsBot;
      return;
    }
    const { vsBot: _old, ...rest } = this.match;
    this.match = vsBot ? { ...rest, vsBot: true } : rest;
  }

  /** Bounded copy (schema limits: 30 entries a side). Game 1 is never sideboarded. */
  private recordPlan(gameNumber: number, plan: SideboardPlan): void {
    if (!Number.isInteger(gameNumber) || gameNumber < 2 || gameNumber > MAX_GAMES) return;
    const clean = (entries: readonly CardEntry[]) =>
      entries
        .filter((e) => e.name.trim().length > 0 && e.name.length <= 200 && Number.isInteger(e.count))
        .map((e) => ({ name: e.name.trim(), count: Math.min(Math.max(e.count, 1), 250) }))
        .slice(0, 30);
    const bounded: SideboardPlan = { in: clean(plan.in), out: clean(plan.out) };
    const game = this.match?.games.find((g) => g.number === gameNumber);
    if (game) game.sideboardPlan = bounded;
    else this.pendingPlans.set(gameNumber, bounded);
  }

  private recordOwnCards(cards: readonly CardEntry[]): void {
    const game = this.openGame();
    if (game) game.ownCardsSeen = mergeMostCopies(game.ownCardsSeen, cards, MAX_OWN_CARDS);
  }

  /** Once per game: the first opening hand reported wins (a replayed state never rewrites it). */
  private recordOpeningHand(cards: readonly CardEntry[]): void {
    const game = this.openGame();
    if (!game || game.openingHand) return;
    const hand = mergeMostCopies(undefined, cards, MAX_OPENING_HAND);
    game.openingHand = hand;
    game.ownCardsInHand = mergeMostCopies(game.ownCardsInHand, hand, MAX_OWN_CARDS);
  }

  private recordMulligans(count: number): void {
    const game = this.openGame();
    if (game && Number.isInteger(count) && count >= 0 && count <= MAX_OPENING_HAND) game.mulligans = count;
  }

  /** Cards in hand count only for a game whose opening hand is known (else "not drawn" would lie). */
  private recordInHand(cards: readonly CardEntry[]): void {
    const game = this.openGame();
    if (game?.openingHand) game.ownCardsInHand = mergeMostCopies(game.ownCardsInHand, cards, MAX_OWN_CARDS);
  }

  private openGame(): Game | undefined {
    return this.gameOpen ? this.match?.games.at(-1) : undefined;
  }

  private endGame(result: GameResult): SessionEvent | null {
    const game = this.gameOpen ? this.match?.games.at(-1) : undefined;
    if (!game) return null; // duplicate or stray "game over": ignore
    game.result = result;
    this.gameOpen = false;
    const tally = this.tally();
    return tally.wins >= this.winsNeeded || tally.losses >= this.winsNeeded ? this.finish() : null;
  }

  /**
   * Games the client's score decided but whose outcome was never observed (a reload, a reconnect, a
   * dropped event) get the score's result, the oldest undecided game first: a game started after a
   * missed outcome left the previous one undecided. Fewer games than before (another match), or both
   * sides at once (order unknown): no guess, the score becomes the new reference. A match the client
   * says is over ends with the client's score, which also counts games played before attaching.
   */
  private recordScore(wins: number, losses: number, over: boolean): SessionEvent | null {
    const match = this.match;
    const before = this.tally();
    const won = this.offset ? wins - this.offset.wins - before.wins : -1;
    const lost = this.offset ? losses - this.offset.losses - before.losses : -1;
    if (match && won >= 0 && lost >= 0 && (won === 0 || lost === 0)) {
      let left = won + lost;
      for (const game of match.games)
        if (left > 0 && !game.result) {
          game.result = won > 0 ? 'win' : 'loss';
          left--;
        }
      if (match.games.at(-1)?.result) this.gameOpen = false;
    }
    const after = this.tally();
    this.offset = { wins: wins - after.wins, losses: losses - after.losses };
    if (!match) return null;
    if (after.wins >= this.winsNeeded || after.losses >= this.winsNeeded) return this.finish();
    return over ? this.finish(wins > losses ? 'win' : losses > wins ? 'loss' : 'draw') : null;
  }

  private leave(): SessionEvent | null {
    if (!this.match) {
      this.pendingVsBot = null; // said for a match that never started here (ADR-0060, ADR-0061)
      this.pendingBestOf = null;
      this.pendingRanked = null;
      this.pendingFacts = {};
      return null;
    }
    return this.tally().decided > 0 ? this.finish() : this.discard();
  }

  private tally() {
    const results = this.match?.games.map((g) => g.result) ?? [];
    const wins = results.filter((r) => r === 'win').length;
    const losses = results.filter((r) => r === 'loss').length;
    const draws = results.filter((r) => r === 'draw').length;
    return { wins, losses, draws, decided: wins + losses + draws };
  }

  private finish(result?: GameResult): SessionEvent {
    const match: Match = {
      ...(this.match as Match),
      endedAt: this.deps.now().toISOString(),
      result: result ?? resultOfGames(this.match?.games ?? []),
    };
    this.reset();
    // Valid by construction (guards above); persistence validates again with MatchSchema before any
    // write. No schema import here keeps Zod out of the in-game bundle.
    return { type: 'match-completed', match };
  }

  private discard(): SessionEvent {
    this.reset();
    return { type: 'match-discarded' };
  }

  private reset(): void {
    this.match = null;
    this.gameOpen = false;
    this.pendingFormat = null;
    this.pendingDeck = null;
    this.pendingVsBot = null;
    this.pendingBestOf = null;
    this.pendingRanked = null;
    this.pendingFacts = {};
    this.pendingPlans = new Map();
  }
}

/**
 * A match whose page is gone for good (a tab closed and not reopened in time, ADR-0060): it ends as if
 * the player had left it — saved with the games already decided, or nothing at all without one. The
 * same rule as `MatchSession` on 'left', without the session itself (the background needs only this).
 */
export const finishSnapshot = (snapshot: SessionSnapshot, endedAt: Date): SessionEvent => {
  const { games } = snapshot.match;
  if (!games.some((g) => g.result !== undefined)) return { type: 'match-discarded' };
  const match = structuredClone(snapshot.match);
  return {
    type: 'match-completed',
    match: { ...match, endedAt: endedAt.toISOString(), result: resultOfGames(games) },
  };
};
