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

/**
 * A game the viewer is watching, not playing (spectator mode): shown, never recorded. Lives in
 * memory only, for the current game: its cards are dropped as soon as the game ends.
 */
export interface SpectatedGame {
  /** The game being watched, or the next one while `phase` is 'between'. */
  readonly gameNumber: number;
  /** 'waiting' = spectating, but no game on screen yet (or the match is over). */
  readonly phase: 'playing' | 'between' | 'waiting';
  /** Cards seen in public zones this game, per seat (seat order, first seen first). */
  readonly seats: ReadonlyArray<{ readonly seat: string; readonly cards: readonly string[] }>;
}

const MAX_PENDING = 500;
const MAX_SPECTATED_CARDS = 200;
const MAX_SEATS = 8;

/** Records a public card for a seat, once, within bounds (in memory, current game only). */
const addSeen = (seats: Map<string, string[]>, seat: string, card: string): void => {
  const cards = seats.get(seat) ?? [];
  if (!seats.has(seat) && seats.size >= MAX_SEATS) return;
  if (!cards.includes(card) && cards.length < MAX_SPECTATED_CARDS) cards.push(card);
  seats.set(seat, cards);
};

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
  private library = new OwnLibraryTracker();
  /** Sticky until the viewer leaves the game screen: a spectated match is never recorded. */
  private spectating = false;
  private watched: { gameNumber: number; playing: boolean; seats: Map<string, string[]> } | null = null;
  /**
   * Public cards of the current game per seat, while playing: lets spectator mode reported mid-game
   * (the stream says so only in its next full state) still show what was already on the table.
   */
  private seenThisGame = new Map<string, string[]>();

  constructor(
    deps: MatchSessionDeps,
    private readonly onEvent: (event: SessionEvent) => void,
  ) {
    this.session = new MatchSession(deps);
  }

  /** The viewer is watching someone else's game (spectator mode). */
  get isSpectating(): boolean {
    return this.spectating;
  }

  /**
   * Spectator mode (from the page or the stream): the match in progress is forgotten without an
   * event, and from now on no seat is the viewer's — nothing reaches MatchSession (no match, no own
   * cards, no draw odds) until the viewer leaves the game screen.
   */
  setSpectator(): void {
    if (this.spectating) return;
    this.spectating = true;
    const playing = this.session.gameInProgress;
    this.session.abandon();
    this.library = new OwnLibraryTracker();
    this.watched = playing ? { gameNumber: this.gameNumber, playing: true, seats: this.seenThisGame } : null;
    this.seenThisGame = new Map();
    const queued = this.pending;
    this.pending = [];
    for (const message of queued) this.watch(message);
  }

  setViewerSeat(seat: string): void {
    if (this.viewer === seat) return;
    this.viewer = seat;
    const queued = this.pending;
    this.pending = [];
    for (const message of queued) this.handle(message);
  }

  handle(message: PublicGameMessage): void {
    if (message.kind === 'spectator') {
      this.setSpectator();
      return;
    }
    if (this.spectating) {
      this.watch(message);
      return;
    }
    if (this.viewer === null) {
      if (this.pending.length < MAX_PENDING) this.pending.push(message);
      return;
    }
    const viewer = this.viewer;
    switch (message.kind) {
      case 'game-started':
        this.library.enterGame(this.gameNumber, 0);
        this.seenThisGame = new Map();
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
        if (this.session.gameInProgress) addSeen(this.seenThisGame, message.seat, message.card);
        if (message.seat !== viewer) this.session.observe({ type: 'opponent-card-seen', name: message.card });
        return;
      case 'game-outcome':
        this.seenThisGame = new Map();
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
    // A spectator has no library of their own: no odds are ever computed.
    return this.viewer === null || this.spectating
      ? { status: 'unavailable', reason: 'waiting' }
      : this.library.view(deck);
  }

  /** The viewer left the game screen (navigation, concession, closed tab). */
  left(): void {
    if (this.spectating) {
      // Nothing to save: forget the watched game, and read the next game's seat from scratch.
      this.spectating = false;
      this.watched = null;
      this.pending = [];
      this.viewer = null;
      return;
    }
    this.emit(this.session.observe({ type: 'left' }));
  }

  /** The game being watched in spectator mode (null when the viewer is not spectating). */
  get spectated(): SpectatedGame | null {
    if (!this.spectating) return null;
    const watched = this.watched;
    if (!watched) return { gameNumber: this.gameNumber, phase: 'waiting', seats: [] };
    return {
      gameNumber: watched.gameNumber,
      phase: watched.playing ? 'playing' : 'between',
      seats: [...watched.seats]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([seat, cards]) => ({ seat, cards: [...cards] })),
    };
  }

  get game(): GameSnapshot | null {
    if (this.spectating) return null;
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
    this.seenThisGame = new Map();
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

  /** Spectator mode: public facts only, for the overlay, in memory, for the current game. */
  private watch(message: PublicGameMessage): void {
    switch (message.kind) {
      case 'game-started':
        this.watched = { gameNumber: this.gameNumber, playing: true, seats: new Map() };
        return;
      case 'turn-began':
        if (!this.watched?.playing && message.turnNumber >= 1)
          this.watched = { gameNumber: this.gameNumber, playing: true, seats: new Map() };
        return;
      case 'score':
        this.gamesPerMatch = message.gamesPerMatch;
        this.gameNumber = message.gameNumber;
        if (message.isMatchOver) this.watched = null;
        else if (message.active && (message.turnNumber ?? 0) >= 1 && !this.watched?.playing)
          this.watched = { gameNumber: message.gameNumber, playing: true, seats: new Map() };
        return;
      case 'card-public':
        if (this.watched?.playing) addSeen(this.watched.seats, message.seat, message.card);
        return;
      case 'game-outcome':
        // The game is over: everything seen in it is dropped.
        if (this.watched?.playing)
          this.watched = { gameNumber: this.watched.gameNumber + 1, playing: false, seats: new Map() };
        return;
      default:
        // Own cards, mulligans, library changes, format: a spectator has none of their own.
        return;
    }
  }

  private emit(event: SessionEvent | null): void {
    if (event) this.onEvent(event);
  }
}
