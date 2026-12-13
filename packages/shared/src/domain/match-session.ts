import type { Format } from '../schemas/card.ts';
import { isFormat } from '../schemas/formats.ts';
import type { GameResult, Match } from '../schemas/match.ts';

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
    }
  | { readonly type: 'opponent-card-seen'; readonly name: string }
  | { readonly type: 'game-ended'; readonly result: GameResult }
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

const MAX_GAMES = 5;
const MAX_CARDS_PER_GAME = 200;

/**
 * Pure state machine: observations in, a schema-valid `Match` out. No DOM, no I/O, no clock of
 * its own (injected), so the lifecycle is deterministic and unit-tested independently of the
 * third-party markup. Out-of-order or duplicated observations are tolerated, never thrown.
 */
export class MatchSession {
  private match: Match | null = null;
  private gameOpen = false;
  private winsNeeded: number;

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

  observe(observation: MatchObservation): SessionEvent | null {
    switch (observation.type) {
      case 'game-started':
        return this.startGame(observation.onThePlay, observation.format, observation.bestOf);
      case 'opponent-card-seen':
        this.recordCard(observation.name);
        return null;
      case 'game-ended':
        return this.endGame(observation.result);
      case 'left':
        return this.leave();
    }
  }

  private startGame(
    onThePlay: boolean,
    format: Format | undefined,
    bestOf: number | undefined,
  ): SessionEvent | null {
    if (!this.match) {
      if (bestOf !== undefined && Number.isInteger(bestOf) && bestOf >= 1 && bestOf <= MAX_GAMES)
        this.winsNeeded = Math.floor(bestOf / 2) + 1;
      else this.winsNeeded = this.deps.winsNeeded ?? 2;
      this.match = {
        id: this.deps.newId(),
        startedAt: this.deps.now().toISOString(),
        format: isFormat(format) ? format : 'other',
        games: [],
      };
    }
    const games = this.match.games;
    // A new game while the previous one never ended: keep it, unfinished (no result).
    if (games.length >= MAX_GAMES) return this.finish();
    games.push({ number: games.length + 1, onThePlay, opponentCardsSeen: [] });
    this.gameOpen = true;
    return null;
  }

  private recordCard(rawName: string): void {
    const game = this.gameOpen ? this.match?.games.at(-1) : undefined;
    const name = rawName.trim();
    if (!game || name.length === 0 || name.length > 200) return;
    if (game.opponentCardsSeen.includes(name) || game.opponentCardsSeen.length >= MAX_CARDS_PER_GAME) return;
    game.opponentCardsSeen.push(name);
  }

  private endGame(result: GameResult): SessionEvent | null {
    const game = this.gameOpen ? this.match?.games.at(-1) : undefined;
    if (!game) return null; // duplicate or stray "game over": ignore
    game.result = result;
    this.gameOpen = false;
    const tally = this.tally();
    return tally.wins >= this.winsNeeded || tally.losses >= this.winsNeeded ? this.finish() : null;
  }

  private leave(): SessionEvent | null {
    if (!this.match) return null;
    return this.tally().decided > 0 ? this.finish() : this.discard();
  }

  private tally() {
    const results = this.match?.games.map((g) => g.result) ?? [];
    const wins = results.filter((r) => r === 'win').length;
    const losses = results.filter((r) => r === 'loss').length;
    const draws = results.filter((r) => r === 'draw').length;
    return { wins, losses, draws, decided: wins + losses + draws };
  }

  private finish(): SessionEvent {
    const { wins, losses } = this.tally();
    const match: Match = {
      ...(this.match as Match),
      endedAt: this.deps.now().toISOString(),
      result: wins > losses ? 'win' : losses > wins ? 'loss' : 'draw',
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
  }
}
