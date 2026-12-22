import {
  continuesSnapshot,
  MatchSession,
  type MatchSessionDeps,
  type SessionEvent,
  type SessionSnapshot,
} from '../domain/match-session.ts';
import { cardKey } from '../metagame/card-key.ts';
import { formatFromDeckSize } from '../metagame/format-detection.ts';
import type { CardEntry } from '../schemas/card.ts';
import type { FormatName } from '../schemas/formats.ts';
import type { DeckLink, Match, SideboardPlan } from '../schemas/match.ts';
import { OpeningHandCapture } from './opening-hand.ts';
import { type Decklist, type LibraryView, OwnLibraryTracker } from './own-library.ts';
import type { PublicGameMessage } from './protocol.ts';

/** What the overlay shows about the match in progress. */
export interface GameSnapshot {
  /** The game being played, or the next one while `phase` is 'between'. */
  readonly gameNumber: number;
  readonly onThePlay: boolean;
  readonly phase: 'playing' | 'between';
  /** The match's own id (the one it is saved under): live swaps are keyed by it (ADR-0037). */
  readonly matchId: string;
  /** Opponent cards seen across the whole match so far, played or revealed (first seen first). */
  readonly opponentCards: readonly string[];
  /**
   * Those of `opponentCards` seen as more than one copy (absent = 1): the most distinct instances seen
   * in any one game of the match, never a sum across games (ADR-0034).
   */
  readonly opponentCopies?: readonly CardEntry[];
  /** Those of `opponentCards` only ever revealed (hand, library), not played yet. */
  readonly opponentRevealed?: readonly string[];
  /**
   * Those of `opponentCards` not seen in the current game (the one being played, or just played while
   * between games), with the earlier games of the match they were seen in (ADR-0032).
   */
  readonly opponentEarlier?: ReadonlyArray<{ readonly name: string; readonly games: readonly number[] }>;
  /**
   * This match's sideboarding so far: the latest main deck the viewer chose (confirmed, or kept) for a
   * game up to this one, as cards in and out from game 1's. Empty lists = game 1's deck kept.
   */
  readonly swaps?: {
    readonly game: number;
    readonly in: readonly CardEntry[];
    readonly out: readonly CardEntry[];
  };
  /** The match format when known (client label or deck size); 'other' = not yet known. */
  readonly format?: FormatName;
  /** The opponent's commander(s), seen in their command zone (ADR-0046); absent = none seen. */
  readonly opponentCommanders?: readonly string[];
  /** The viewer's own cards outside the library this game (drawn, played…), name → copies. */
  readonly ownCards: readonly CardEntry[];
}

/**
 * The viewer's own deck as the game client shows it (ADR-0025): registered for the match (match
 * details), or read from the sideboarding prompt before game 2. Main deck of game 1 + sideboard.
 */
export interface ClientDeck {
  readonly mainboard: readonly CardEntry[];
  readonly sideboard: readonly CardEntry[];
  readonly source: 'match' | 'sideboarding';
}

type Counts = Map<string, number>;

/** Names → copies, first spelling kept (names compared with cardKey). */
const countNames = (names: readonly string[]): Counts => {
  const byKey = new Map<string, { name: string; count: number }>();
  for (const name of names) {
    const key = cardKey(name);
    const current = byKey.get(key);
    if (current) current.count++;
    else byKey.set(key, { name, count: 1 });
  }
  return new Map([...byKey.values()].map(({ name, count }) => [name, count]));
};
const entries = (counts: ReadonlyMap<string, number>): CardEntry[] =>
  [...counts].map(([name, count]) => ({ name, count }));

/** What game N's main deck changes from game 1's: cards in (added) and out (removed). */
export const sideboardDiff = (
  game1: ReadonlyMap<string, number>,
  next: ReadonlyMap<string, number>,
): SideboardPlan => {
  const keyed = (m: ReadonlyMap<string, number>) => {
    const out = new Map<string, { name: string; count: number }>();
    for (const [name, count] of m) {
      const key = cardKey(name);
      const current = out.get(key);
      out.set(key, { name: current?.name ?? name, count: (current?.count ?? 0) + count });
    }
    return out;
  };
  const before = keyed(game1);
  const after = keyed(next);
  const side = (from: typeof before, to: typeof before) =>
    [...to]
      .map(([key, { name, count }]) => ({ name, count: count - (from.get(key)?.count ?? 0) }))
      .filter((e) => e.count > 0)
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 30);
  return { in: side(before, after), out: side(after, before) };
};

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

/**
 * A match in progress as this tracker holds it (ADR-0060): the session, and the viewer's main deck of
 * each game the client showed (game 1 = the registered list), for the sideboarding still to come.
 */
export interface TrackerDraft {
  readonly session: SessionSnapshot;
  readonly mains: ReadonlyArray<readonly [number, readonly CardEntry[]]>;
}

/** A draft offered to a page that joins a match, and how long ago it was written. */
export interface DraftOffer {
  readonly draft: TrackerDraft;
  readonly ageMs: number;
}

/** The match details (format, own list, bot at the table): never held, they precede the match. */
const MATCH_DETAILS: ReadonlySet<PublicGameMessage['kind']> = new Set([
  'match-format',
  'own-decklist',
  'match-players',
  'match-setup',
  'match-identity',
  'seat-names',
]);
/** Game messages held at most until the first full state (then they go on without a draft). */
const MAX_HELD = 500;
/** Opponent cards whose copies are counted per match, and instance ids kept per card and game. */
const MAX_COUNTED_CARDS = 400;
/** Card instances whose first name is remembered per game (both decks, tokens never reported). */
const MAX_FACES = 600;
const MAX_COPIES = 60;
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
  /** The viewer's seat came from the stream itself (`viewer`, ADR-0061): the page's no longer counts. */
  private seatFromStream = false;
  private pending: PublicGameMessage[] = [];
  private gamesPerMatch: number | undefined;
  private gameNumber = 1;
  private library = new OwnLibraryTracker();
  /** The viewer's opening hand, mulligans and cards in hand this game (deck deep dive, ADR-0058). */
  private hand = new OpeningHandCapture();
  /** Sticky until the viewer leaves the game screen: a spectated match is never recorded. */
  private spectating = false;
  private watched: { gameNumber: number; playing: boolean; seats: Map<string, string[]> } | null = null;
  /**
   * Public cards of the current game per seat, while playing: lets spectator mode reported mid-game
   * (the stream says so only in its next full state) still show what was already on the table.
   */
  private seenThisGame = new Map<string, string[]>();
  /** Main deck per game number, as the client showed it (game 1: registered; 2+: sideboarded). */
  private mains = new Map<number, Counts>();
  private clientSideboard: CardEntry[] | null = null;
  private clientSource: ClientDeck['source'] | null = null;
  /**
   * The sideboarding prompt waiting for the viewer's answer. `nextGame` null = not known yet: no score
   * seen since the match (or the page) was picked up, so the prompt and its answer wait for one.
   */
  private prompt: {
    options: readonly string[];
    mainCount: number;
    nextGame: number | null;
    answer?: { kept: readonly number[] | null };
  } | null = null;
  /** A score of the client was seen for this match: its count of games played is known. */
  private scoreSeen = false;
  private winsSoFar = 0;
  /** Games the client counts as finished in this match (`gamesPlayed`), from its last score. */
  private gamesPlayed = 0;
  /** The last score ended its match (or the viewer left it): the next game to start is a game 1. */
  private matchOver = false;
  /** The format the client named for this match, as soon as it does (before any game starts). */
  private clientFormat: FormatName | null = null;
  /** This match's opponent cards revealed but not seen played yet (card keys). */
  private revealedOnly = new Set<string>();
  private playedKeys = new Set<string>();
  /** This match's opponent commanders (ADR-0046), as the last full state flagged them. */
  private opponentCommanders: readonly string[] = [];
  /**
   * This match's opponent copies (ADR-0034): per card key, per game, the distinct instance ids seen.
   * Ids are per game, so games never mix; a sighting without an id is one copy (an empty set).
   */
  private copies = new Map<string, Map<number, Set<number>>>();
  /**
   * The name each card instance (its per-game id) was first seen under in this game (ADR-0061): a
   * double-faced card that transforms keeps its id but shows its other face, which would count as
   * another card (a second opponent card, a signature missed, a card of the viewer's never drawn).
   */
  private faces = new Map<number, string>();
  /** The viewer's own cards' land types seen so far (ADR-0062), and those not handed out yet. */
  private landTypes = new Map<string, boolean>();
  private learntLands: Array<readonly [string, boolean]> = [];
  /**
   * The client's number of the last game seen ending (outcome or score): a replayed or late state
   * of that game never opens it again (ADR-0031). Cleared when a game starts or the viewer leaves.
   */
  private settled: number | null = null;
  /**
   * Until the first full state after this page joined (ADR-0060): the game messages held meanwhile, the
   * draft on offer (undefined = not known yet), and who hears whether it was taken.
   */
  private awaiting: {
    late: boolean;
    held: PublicGameMessage[];
    offer: DraftOffer | null | undefined;
    decided: (adopted: boolean) => void;
  } | null = null;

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
    // Held until the first state: the watched game's own messages, shown like any other below.
    const held = this.giveUpWaiting();
    const playing = this.session.gameInProgress;
    this.session.abandon();
    this.library = new OwnLibraryTracker();
    this.hand = new OpeningHandCapture();
    this.forgetClientDeck();
    this.watched = playing ? { gameNumber: this.gameNumber, playing: true, seats: this.seenThisGame } : null;
    this.seenThisGame = new Map();
    const queued = this.pending;
    this.pending = [];
    for (const message of [...queued, ...held]) this.watch(message);
  }

  /**
   * A page joining a match cannot tell which match, nor which game, it is in until the client's first
   * full state (its score) comes (ADR-0060). Until then game messages are held, and played in their
   * order once it is known whether `offerDraft` continues a match saved before (a reload, a script
   * injected again after an update, another tab). `late` = injected into a page already open: what it
   * catches of a game under way is dropped until a game starts or a state comes.
   */
  awaitState(late: boolean): void {
    this.awaiting = { late, held: [], offer: undefined, decided: () => undefined };
  }

  /**
   * The draft of the match this tab (or a closed one) was playing, or null. `decided` hears once
   * whether it was taken — never if no state ever comes (a page that shows no match).
   */
  offerDraft(offer: DraftOffer | null, decided: (adopted: boolean) => void = () => undefined): void {
    const waiting = this.awaiting;
    if (!waiting || waiting.offer !== undefined) {
      if (offer) decided(false);
      return;
    }
    waiting.offer = offer;
    waiting.decided = decided;
    if (waiting.held.some((m) => m.kind === 'score')) this.settle();
  }

  /** The match in progress as it stands, to continue it in another copy (ADR-0060); null if none. */
  snapshot(): TrackerDraft | null {
    const session = this.spectating ? null : this.session.snapshot();
    if (!session) return null;
    return { session, mains: [...this.mains].map(([n, main]) => [n, entries(main)] as const) };
  }

  /** The first state came (or too long a wait): continue the offered draft if it is this match. */
  private settle(): void {
    const waiting = this.awaiting;
    if (!waiting) return;
    this.awaiting = null;
    const offer = waiting.offer ?? null;
    const score = waiting.held.find((m) => m.kind === 'score');
    const mine = score && this.viewer !== null ? score.winsBySeat[Number(this.viewer)] : undefined;
    let adopted = false;
    if (offer && score && mine !== undefined) {
      const total = score.winsBySeat.reduce((t, w) => t + w, 0);
      adopted = continuesSnapshot(
        offer.draft.session,
        {
          wins: mine,
          losses: total - mine,
          gamesPlayed: score.gamesPlayed ?? total,
          gamesPerMatch: score.gamesPerMatch,
          active: score.active,
          turnNumber: score.turnNumber,
        },
        offer.ageMs,
      );
    }
    if (adopted && offer) {
      this.session.resume(offer.draft.session);
      this.mains = new Map(
        offer.draft.mains.map(([n, list]) => [n, new Map(list.map((e) => [e.name, e.count]))]),
      );
    }
    if (offer) waiting.decided(adopted);
    for (const message of waiting.held) this.handle(message);
  }

  /** Holds a game message until the first state; true when held (or dropped) here. */
  private hold(message: PublicGameMessage): boolean {
    const waiting = this.awaiting;
    if (!waiting || MATCH_DETAILS.has(message.kind)) return false;
    // Injected mid-game: fragments of a game under way say nothing reliable; a start or a state does.
    if (
      waiting.late &&
      waiting.held.length === 0 &&
      message.kind !== 'game-started' &&
      message.kind !== 'score'
    )
      return true;
    waiting.held.push(message);
    if (message.kind === 'score' ? waiting.offer !== undefined : waiting.held.length >= MAX_HELD) {
      if (waiting.offer === undefined) waiting.offer = null; // waited long enough: no draft
      this.settle();
    }
    return true;
  }

  /** The viewer's seat, once known (null before, and while spectating). */
  get viewerSeat(): string | null {
    return this.spectating ? null : this.viewer;
  }

  /**
   * Device-only facts the adapter learnt about the match in progress (ADR-0063): the keyed
   * fingerprint of the opponent, the player's own rating. Never while spectating.
   */
  addDeviceFacts(facts: Partial<Pick<Match, 'opponentKey' | 'rating'>>): void {
    if (!this.spectating) this.session.observe({ type: 'device-facts', facts });
  }

  /** The viewer's seat as the page shows it; the stream's own word (`viewer` messages) wins. */
  setViewerSeat(seat: string): void {
    if (!this.seatFromStream) this.seatAt(seat);
  }

  private seatAt(seat: string): void {
    if (this.viewer === seat) return;
    this.viewer = seat;
    const queued = this.pending;
    this.pending = [];
    for (const message of queued) this.handle(message);
  }

  handle(incoming: PublicGameMessage): void {
    if (incoming.kind === 'viewer') {
      if (this.spectating) return;
      this.seatFromStream = true;
      this.seatAt(incoming.seat);
      return;
    }
    if (incoming.kind === 'spectator') {
      this.setSpectator();
      return;
    }
    if (this.spectating) {
      this.watch(incoming);
      return;
    }
    if (this.viewer === null) {
      if (this.pending.length < MAX_PENDING) this.pending.push(incoming);
      return;
    }
    if (this.hold(incoming)) return;
    const viewer = this.viewer;
    const message = this.firstFaces(incoming);
    switch (message.kind) {
      case 'game-started':
        this.faces = new Map();
        this.settled = null;
        // A game under way closes the sideboarding prompt: a DECLINE now is another choice's.
        this.prompt = null;
        this.library.enterGame(this.gameNumber, 0);
        this.hand.enterGame(this.gameNumber, 0);
        this.seenThisGame = new Map();
        this.emit(
          this.session.observe({
            type: 'game-started',
            onThePlay: message.firstSeat === viewer,
            // The client's number, not ours: a game 1 conceded before its first turn was never opened.
            number: this.matchOver ? 1 : Math.max(this.gameNumber, this.gamesPlayed + 1),
            ...(this.gamesPerMatch === undefined ? {} : { bestOf: this.gamesPerMatch }),
          }),
        );
        return;
      case 'turn-began':
        // A turn is played: sideboarding is over, even when the game's start event was missed.
        if (message.turnNumber >= 1) this.prompt = null;
        this.library.turnBegan();
        this.hand.turnBegan();
        this.attachMidGame(message.turnNumber, message.seat, viewer);
        this.flushHand();
        return;
      case 'hand-kept':
        if (message.seat !== viewer) return;
        this.library.handKept();
        this.hand.kept(message.handSize);
        this.flushHand();
        return;
      case 'hand-settled':
        if (message.seat !== viewer) return;
        this.hand.settled(message.handSize, message.mulligans);
        this.flushHand();
        return;
      case 'own-cards':
        if (message.seat === viewer) {
          this.learnLands(message.cards);
          this.library.observe(message);
          this.observeOwnCards(message.cards, message.complete ? message.librarySize : null);
          const inHand = this.hand.observe(message.cards);
          this.flushHand();
          if (inHand?.length)
            this.session.observe({ type: 'own-cards-in-hand', cards: entries(countNames(inHand)) });
        }
        return;
      case 'match-format':
        this.clientFormat = message.format;
        this.session.observe({ type: 'format', format: message.format, source: 'protocol' });
        return;
      case 'match-players':
        this.session.observe({ type: 'players', vsBot: message.vsBot });
        return;
      case 'match-identity':
        // Only the id reaches the match; who plays it stays with the adapter (ADR-0063).
        if (message.id) this.session.observe({ type: 'device-facts', facts: { endstepMatchId: message.id } });
        return;
      case 'match-setup':
        // The client's score, when it comes, says the same and wins (game-started's own count).
        if (message.ranked !== undefined) this.session.observe({ type: 'ranked', ranked: message.ranked });
        if (message.gamesPerMatch !== undefined)
          this.emit(this.session.observe({ type: 'best-of', games: message.gamesPerMatch }));
        return;
      case 'match-ended':
        // Its last state or the game gone from the server: decided games stand, as when leaving.
        this.settled = null;
        this.matchOver = true;
        this.emit(this.session.observe({ type: 'left' }));
        return;
      case 'library-touched':
        if (message.seat === viewer) this.library.touched(message);
        return;
      case 'own-decklist':
        this.mains.set(1, new Map(message.mainboard.map((e) => [e.name, e.count])));
        this.clientSource = 'match';
        return;
      case 'sideboarding':
        this.onPrompt(message.options, message.mainCount);
        return;
      case 'sideboard-submitted':
        this.onSubmitted(message.kept);
        return;
      case 'board':
        // A full state's public cards: what a page joined mid-game (or a socket that dropped events)
        // has not seen played. Recorded once per game like any card seen.
        if (this.session.gameInProgress && message.seat !== viewer && message.commanders?.length)
          this.opponentCommanders = message.commanders;
        if (this.session.gameInProgress)
          message.cards.forEach((card, i) => {
            const id = message.ids?.[i];
            this.handle({ kind: 'card-public', seat: message.seat, card, ...(id == null ? {} : { id }) });
          });
        return;
      case 'card-public': {
        // The viewer's own reveals say nothing new: their cards are known by name already.
        if (message.revealed && message.seat === viewer) return;
        if (this.session.gameInProgress && !message.revealed)
          addSeen(this.seenThisGame, message.seat, message.card);
        if (message.seat === viewer) return;
        const key = cardKey(message.card);
        if (!message.revealed) {
          this.playedKeys.add(key);
          this.revealedOnly.delete(key);
        } else if (!this.playedKeys.has(key)) this.revealedOnly.add(key);
        this.session.observe({ type: 'opponent-card-seen', name: message.card });
        this.countCopy(key, message.id);
        return;
      }
      case 'game-outcome':
        this.seenThisGame = new Map();
        this.settled = this.gameNumber;
        this.emit(
          this.session.observe({
            type: 'game-ended',
            result: message.winnerSeat === null ? 'draw' : message.winnerSeat === viewer ? 'win' : 'loss',
          }),
        );
        return;
      case 'score': {
        const previous = { game: this.gameNumber, open: this.session.gameInProgress, wins: this.winsSoFar };
        this.gamesPerMatch = message.gamesPerMatch;
        if (message.gameNumber !== this.gameNumber) this.faces = new Map(); // ids are per game
        this.gameNumber = message.gameNumber;
        const wins = message.winsBySeat.reduce((t, w) => t + w, 0);
        this.winsSoFar = wins;
        this.gamesPlayed = message.gamesPlayed ?? wins;
        this.matchOver = message.isMatchOver;
        this.scoreSeen = true;
        if (wins < previous.wins) this.settled = null; // another match
        // The running score settles a game whose outcome event never came (ADR-0031).
        const mine = message.winsBySeat[Number(viewer)];
        if (mine !== undefined) {
          const over = message.isMatchOver;
          this.emit(this.session.observe({ type: 'score', wins: mine, losses: wins - mine, over }));
          if (previous.open && !this.session.gameInProgress) this.settled = previous.game;
        }
        this.library.enterGame(message.gameNumber, message.turnNumber);
        this.hand.enterGame(message.gameNumber, message.turnNumber);
        if (
          message.active &&
          !message.isMatchOver &&
          message.turnNumber !== null &&
          message.activeSeat !== null
        )
          this.attachMidGame(message.turnNumber, message.activeSeat, viewer);
        this.placePrompt();
        return;
      }
    }
  }

  /**
   * The viewer's library for exact draw odds (ADR-0016). The main deck the client showed for this
   * game wins (registered, or submitted when sideboarding); otherwise `deck` (the player's choice).
   */
  libraryView(deck: Decklist | null): LibraryView {
    // A spectator has no library of their own: no odds are ever computed.
    if (this.viewer === null || this.spectating) return { status: 'unavailable', reason: 'waiting' };
    const client = this.mains.get(this.gameNumber);
    return client ? this.library.view(client, { sideboarded: this.gameNumber > 1 }) : this.library.view(deck);
  }

  /**
   * The main deck to show for the game in progress: the one the client showed for it, else the
   * latest one before it (between games, until the sideboarding answer arrives). Draw odds use only
   * the list of this very game (libraryView). null = the client showed none.
   */
  get currentMain(): readonly CardEntry[] | null {
    if (this.spectating) return null;
    const known = [...this.mains.keys()].filter((n) => n <= this.gameNumber).sort((a, b) => b - a)[0];
    const main = known === undefined ? undefined : this.mains.get(known);
    return main ? entries(main) : null;
  }

  /** The match format as far as known: the client's label (even before a game starts), else the match's. */
  get format(): FormatName | null {
    if (this.spectating) return null;
    const current = this.session.current?.format;
    return this.clientFormat ?? (current && current !== 'other' ? current : null);
  }

  /** The viewer's own deck for this match as the client showed it (null until it does). */
  get clientDeck(): ClientDeck | null {
    const main = this.spectating ? undefined : this.mains.get(1);
    if (!main || this.clientSource === null) return null;
    return { mainboard: entries(main), sideboard: this.clientSideboard ?? [], source: this.clientSource };
  }

  /** The background reconciled the client's deck with the saved decks: the match is linked to it. */
  linkDeck(link: { deckId: string; link: DeckLink; revisionId?: string }): void {
    if (this.spectating) return;
    this.session.observe({ type: 'deck', ...link });
  }

  /** The viewer left the game screen (navigation, concession, closed tab). */
  left(): void {
    this.giveUpWaiting();
    this.seatFromStream = false; // the next game screen says its own
    if (this.spectating) {
      // Nothing to save: forget the watched game, and read the next game's seat from scratch.
      this.spectating = false;
      this.watched = null;
      this.pending = [];
      this.viewer = null;
      return;
    }
    this.settled = null;
    this.matchOver = true;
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
    // One entry per card across the games, however the client spelt it (first spelling kept).
    const byKey = new Map<string, string>();
    for (const name of match.games.flatMap((g) => g.opponentCardsSeen))
      if (!byKey.has(cardKey(name))) byKey.set(cardKey(name), name);
    const opponentCards = [...byKey.values()];
    const revealed = opponentCards.filter((name) => this.revealedOnly.has(cardKey(name)));
    // Cards of earlier games only: still shown (known threats, the estimate), told apart.
    const seenIn = (key: string) =>
      match.games.filter((g) => g.opponentCardsSeen.some((n) => cardKey(n) === key)).map((g) => g.number);
    const earlier = opponentCards
      .map((name) => ({ name, games: seenIn(cardKey(name)) }))
      .filter((c) => c.games.length > 0 && !c.games.includes(last.number));
    const opponentCopies = opponentCards.flatMap((name) => {
      const games = [...(this.copies.get(cardKey(name))?.values() ?? [])];
      const count = Math.max(1, ...games.map((ids) => ids.size));
      return count > 1 ? [{ name, count }] : [];
    });
    const gameNumber = playing ? last.number : last.number + 1;
    const swaps = this.swapsUpTo(gameNumber);
    return {
      matchId: match.id,
      gameNumber,
      onThePlay: last.onThePlay,
      phase: playing ? 'playing' : 'between',
      opponentCards,
      ...(opponentCopies.length > 0 ? { opponentCopies } : {}),
      ...(revealed.length > 0 ? { opponentRevealed: revealed } : {}),
      ...(earlier.length > 0 ? { opponentEarlier: earlier } : {}),
      ...(swaps ? { swaps } : {}),
      format: match.format,
      ...(this.opponentCommanders.length > 0 ? { opponentCommanders: this.opponentCommanders } : {}),
      ownCards: playing ? entries(this.library.outside()) : [],
    };
  }

  /**
   * The viewer's sideboarding prompt: its first `mainCount` options are the main deck of the game
   * just played, the rest the sideboard. Game 1's prompt also tells the whole deck when the match
   * details did not; a later prompt tells the main deck of a game whose answer was not seen.
   */
  private onPrompt(options: readonly string[], mainCount: number): void {
    // Games finished: the client's own count (`gamesPlayed`, games never seen open included), else ours,
    // where one in progress (opened early by a state that already named the next game) is not.
    const games = (this.session.current?.games.length ?? 0) - Number(this.session.gameInProgress);
    // A prompt before any score or game (a delta read first after a reload or a reset) prepares an
    // unknown game: taking it for game 1's would make a later game's main deck the baseline of every
    // swap (ADR-0059). It waits for the client's score.
    if (!this.scoreSeen && games <= 0) {
      this.prompt = { options, mainCount, nextGame: null };
      return;
    }
    const played = Math.max(games, this.gamesPlayed, this.winsSoFar, 1);
    const shown = countNames(options.slice(0, mainCount));
    const side = entries(countNames(options.slice(mainCount))).slice(0, 30);
    if (played === 1) {
      if (!this.mains.has(1)) {
        this.mains.set(1, shown);
        this.clientSource = 'sideboarding';
      }
      this.clientSideboard ??= side;
    } else if (!this.mains.has(played)) this.recordMain(played, shown);
    this.prompt = { options, mainCount, nextGame: played + 1 };
  }

  /** The game the open sideboarding prompt prepares, or null when none is open or not known yet (diagnostics). */
  get sideboardingFor(): number | null {
    return this.prompt?.nextGame ?? null;
  }

  /** A sideboarding prompt is open, whether or not the game it prepares is known yet (diagnostics). */
  get sideboardingOpen(): boolean {
    return this.prompt !== null;
  }

  /** A prompt (and the answer to it) waiting for a score: the score says which game it prepares. */
  private placePrompt(): void {
    const waiting = this.prompt;
    if (!waiting || waiting.nextGame !== null) return;
    this.prompt = null;
    this.onPrompt(waiting.options, waiting.mainCount);
    if (waiting.answer) this.onSubmitted(waiting.answer.kept);
  }

  /**
   * The viewer's answer: the next game's main deck (DECLINE keeps the one shown). The prompt stays open
   * until the next game is under way: an answer withdrawn and sent again replaces the first.
   */
  private onSubmitted(kept: readonly number[] | null): void {
    const prompt = this.prompt;
    if (!prompt) return; // a DECLINE of anything else than sideboarding
    if (prompt.nextGame === null) {
      prompt.answer = { kept }; // the latest answer, read once a score places the prompt
      return;
    }
    const names =
      kept === null ? prompt.options.slice(0, prompt.mainCount) : kept.map((i) => prompt.options[i]);
    if (names.some((n) => n === undefined)) return;
    this.recordMain(prompt.nextGame, countNames(names as string[]));
  }

  /** The latest game ≥ 2, up to `gameNumber`, whose main deck the viewer chose: its swaps from game 1. */
  private swapsUpTo(gameNumber: number): GameSnapshot['swaps'] {
    const game1 = this.mains.get(1);
    const game = [...this.mains.keys()].filter((n) => n >= 2 && n <= gameNumber).sort((a, b) => b - a)[0];
    const main = game === undefined ? undefined : this.mains.get(game);
    if (!game1 || game === undefined || !main) return undefined;
    return { game, ...sideboardDiff(game1, main) };
  }

  private recordMain(gameNumber: number, main: Counts): void {
    this.mains.set(gameNumber, main);
    const game1 = this.mains.get(1);
    if (gameNumber >= 2 && game1)
      this.session.observe({ type: 'sideboard', gameNumber, plan: sideboardDiff(game1, main) });
  }

  /** The land types learnt since the last call (ADR-0062), for the player's local card memory. */
  takeLearntLands(): Array<readonly [string, boolean]> {
    const learnt = this.learntLands;
    this.learntLands = [];
    return learnt;
  }

  private learnLands(cards: readonly { name: string; land?: boolean | undefined }[]): void {
    for (const { name, land } of cards) {
      if (land === undefined || this.landTypes.size >= MAX_FACES) continue;
      const known = this.landTypes.get(name);
      if (known === true || known === land) continue; // a land stays one (an MDFC played as land)
      this.landTypes.set(name, land);
      this.learntLands.push([name, land]);
    }
  }

  /** Each card instance under the name it was first seen with in this game (`faces`). */
  private firstFaces(message: PublicGameMessage): PublicGameMessage {
    const face = (id: number | undefined, name: string): string => {
      if (id === undefined) return name;
      const first = this.faces.get(id);
      if (first !== undefined) return first;
      if (this.faces.size < MAX_FACES) this.faces.set(id, name);
      return name;
    };
    if (message.kind === 'card-public' && message.id !== undefined) {
      const card = face(message.id, message.card);
      return card === message.card ? message : { ...message, card };
    }
    if (message.kind === 'own-cards')
      return { ...message, cards: message.cards.map((c) => ({ ...c, name: face(c.id, c.name) })) };
    return message;
  }

  private forgetClientDeck(): void {
    this.faces = new Map();
    this.mains = new Map();
    this.clientSideboard = null;
    this.clientSource = null;
    this.prompt = null;
    this.scoreSeen = false;
    this.winsSoFar = 0;
    this.gamesPlayed = 0;
    this.matchOver = true;
    this.clientFormat = null;
    this.revealedOnly = new Set();
    this.playedKeys = new Set();
    this.opponentCommanders = [];
    this.copies = new Map();
  }

  /** One opponent card seen in the game in progress: its instance id joins that game's copies. */
  private countCopy(key: string, id: number | undefined): void {
    const game = this.session.gameInProgress ? this.session.current?.games.at(-1)?.number : undefined;
    if (game === undefined || (!this.copies.has(key) && this.copies.size >= MAX_COUNTED_CARDS)) return;
    const games = this.copies.get(key) ?? new Map<number, Set<number>>();
    const ids = games.get(game) ?? new Set<number>();
    if (id !== undefined && ids.size < MAX_COPIES) ids.add(id);
    this.copies.set(key, games.set(game, ids));
  }

  /**
   * Hands the session what the opening-hand capture learnt, once a game is open to hold it (the
   * hand may be locked before the game is: a page that missed GAME_STARTED opens it at turn 1).
   * Repeats are harmless: the session keeps the first opening hand, a count set again is the same.
   */
  private flushHand(): void {
    const { opening, mulligans } = this.hand;
    if (!this.session.gameInProgress) return;
    if (opening) this.session.observe({ type: 'opening-hand', cards: entries(countNames(opening)) });
    if (mulligans !== null) this.session.observe({ type: 'mulligans', count: mulligans });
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
    if (this.session.gameInProgress || turnNumber < 1 || this.gameNumber === this.settled) return;
    this.seenThisGame = new Map();
    const firstIsActive = turnNumber % 2 === 1;
    const viewerIsActive = activeSeat === viewer;
    this.emit(
      this.session.observe({
        type: 'game-started',
        onThePlay: firstIsActive === viewerIsActive,
        number: this.gameNumber,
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
        if (this.watched?.playing && !message.revealed)
          addSeen(this.watched.seats, message.seat, message.card);
        return;
      case 'board':
        if (this.watched?.playing)
          for (const card of message.cards) addSeen(this.watched.seats, message.seat, card);
        return;
      case 'match-ended':
        this.watched = null;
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

  /**
   * No match of the viewer's will be continued (spectating, left): no draft is taken. Returns the
   * messages held meanwhile (a spectator shows them; leaving drops them).
   */
  private giveUpWaiting(): PublicGameMessage[] {
    const waiting = this.awaiting;
    if (!waiting) return [];
    this.awaiting = null;
    if (waiting.offer) waiting.decided(false);
    return waiting.held;
  }

  private emit(event: SessionEvent | null): void {
    if (!event) return;
    // The match is over (saved or discarded): the next one brings its own deck.
    this.forgetClientDeck();
    this.onEvent(event);
  }
}
