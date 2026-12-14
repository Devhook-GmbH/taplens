import { MatchSession, type MatchSessionDeps, type SessionEvent } from '../domain/match-session.ts';
import { formatFromDeckSize } from '../metagame/format-detection.ts';
import type { FormatName } from '../schemas/formats.ts';
import { type Decklist, type LibraryView, OwnLibraryTracker } from './own-library.ts';
import type { PublicGameMessage } from './protocol.ts';

/** What the overlay shows about the match in progress. */
export interface GameSnapshot {
  /** The game being played, or the next one while `phase` is 'between'. */
  readonly gameNumber: number;
  readonly onThePlay: boolean;
  readonly phase: 'playing' | 'between';
  /** Opponent cards seen in public zones across the whole match so far (first seen first). */
  readonly opponentCards: readonly string[];
  /** The match format when known (client label or deck size); 'other' = not yet known. */
  readonly format?: FormatName;
}

const MAX_PENDING = 500;

/**
 * Turns public endstep.cc game messages into the match lifecycle (MatchSession), from the
 * viewer's point of view. Pure and DOM-free: the viewer's seat is set by the caller (read from the
 * page), messages received before it is known are buffered (bounded).
 */
export class EndstepMatchTracker {
  private readonly session: MatchSession;
  private viewer: string | null = null;
  private pending: PublicGameMessage[] = [];
  private gamesPerMatch: number | undefined;
  private gameNumber = 1;
  private readonly library = new OwnLibraryTracker();

  constructor(
    deps: MatchSessionDeps,
    private readonly onEvent: (event: SessionEvent) => void,
  ) {
    this.session = new MatchSession(deps);
  }

  setViewerSeat(seat: string): void {
    if (this.viewer === seat) return;
    this.viewer = seat;
    const queued = this.pending;
    this.pending = [];
    for (const message of queued) this.handle(message);
  }

  handle(message: PublicGameMessage): void {
    if (this.viewer === null) {
      if (this.pending.length < MAX_PENDING) this.pending.push(message);
      return;
    }
    const viewer = this.viewer;
    switch (message.kind) {
      case 'game-started':
        this.library.enterGame(this.gameNumber, 0);
        this.emit(
          this.session.observe({
            type: 'game-started',
            onThePlay: message.firstSeat === viewer,
            ...(this.gamesPerMatch === undefined ? {} : { bestOf: this.gamesPerMatch }),
          }),
        );
        return;
      case 'turn-began':
        this.library.turnBegan();
        this.attachMidGame(message.turnNumber, message.seat, viewer);
        return;
      case 'hand-kept':
        if (message.seat === viewer) this.library.handKept();
        return;
      case 'own-cards':
        if (message.seat === viewer) {
          this.library.observe(message);
          this.observeOwnCards(message.cards, message.complete ? message.librarySize : null);
        }
        return;
      case 'match-format':
        this.session.observe({ type: 'format', format: message.format, source: 'protocol' });
        return;
      case 'library-touched':
        if (message.seat === viewer) this.library.touched(message);
        return;
      case 'card-public':
        if (message.seat !== viewer) this.session.observe({ type: 'opponent-card-seen', name: message.card });
        return;
      case 'game-outcome':
        this.emit(
          this.session.observe({
            type: 'game-ended',
            result: message.winnerSeat === null ? 'draw' : message.winnerSeat === viewer ? 'win' : 'loss',
          }),
        );
        return;
      case 'score':
        this.gamesPerMatch = message.gamesPerMatch;
        this.gameNumber = message.gameNumber;
        this.library.enterGame(message.gameNumber, message.turnNumber);
        if (
          message.active &&
          !message.isMatchOver &&
          message.turnNumber !== null &&
          message.activeSeat !== null
        )
          this.attachMidGame(message.turnNumber, message.activeSeat, viewer);
        return;
    }
  }

  /** The viewer's library for exact draw odds, given their active decklist (ADR-0016). */
  libraryView(deck: Decklist | null): LibraryView {
    return this.viewer === null ? { status: 'unavailable', reason: 'waiting' } : this.library.view(deck);
  }

  /** The viewer left the game screen (navigation, concession, closed tab). */
  left(): void {
    this.emit(this.session.observe({ type: 'left' }));
  }

  get game(): GameSnapshot | null {
    const match = this.session.current;
    const last = match?.games.at(-1);
    if (!match || !last) return null;
    const playing = this.session.gameInProgress;
    return {
      gameNumber: playing ? last.number : last.number + 1,
      onThePlay: last.onThePlay,
      phase: playing ? 'playing' : 'between',
      opponentCards: [...new Set(match.games.flatMap((g) => g.opponentCardsSeen))],
      format: match.format,
    };
  }

  /**
   * Own cards outside the library (instance ids are stable within a game): copies per name = distinct
   * ids seen, for deck recognition. Library + cards outside it = deck size ⇒ Commander/limited.
   */
  private observeOwnCards(cards: readonly { id: number; name: string }[], librarySize: number | null): void {
    const ids = new Map<string, Set<number>>();
    for (const { id, name } of cards) {
      const set = ids.get(name) ?? new Set<number>();
      set.add(id);
      ids.set(name, set);
    }
    if (ids.size > 0)
      this.session.observe({
        type: 'own-cards',
        cards: [...ids].map(([name, set]) => ({ name, count: set.size })),
      });
    const format = librarySize === null ? null : formatFromDeckSize(librarySize + cards.length);
    if (format) this.session.observe({ type: 'format', format, source: 'deck-size' });
  }

  /**
   * Attached while a game is already running (extension loaded mid-game): no GAME_STARTED will
   * come for it, so open it from the first turn or state seen. Two players alternate from turn 1:
   * the active player of an odd turn is the one who played first.
   */
  private attachMidGame(turnNumber: number, activeSeat: string, viewer: string): void {
    if (this.session.gameInProgress || turnNumber < 1) return;
    const firstIsActive = turnNumber % 2 === 1;
    const viewerIsActive = activeSeat === viewer;
    this.emit(
      this.session.observe({
        type: 'game-started',
        onThePlay: firstIsActive === viewerIsActive,
        ...(this.gamesPerMatch === undefined ? {} : { bestOf: this.gamesPerMatch }),
      }),
    );
  }

  private emit(event: SessionEvent | null): void {
    if (event) this.onEvent(event);
  }
}
