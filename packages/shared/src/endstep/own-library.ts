import type { PublicGameMessage } from './protocol.ts';

/**
 * The viewer's own library, reconstructed exactly for draw odds (ADR-0016). Pure and DOM-free.
 *
 * Exactness, not estimation: the library is the active decklist minus every own card the server
 * shows outside it (hand, battlefield, graveyard, exile, stack — identified by per-game instance
 * id), and the cards that can be drawn next are uniformly random only while nothing made their
 * order known. When the composition is exact but the order is partly known (a card put into the
 * library during the game, revealed and not yet seen leaving it, or bottomed without being
 * identified), the view is `approximate`: the same pool, its odds computed as if the order were
 * random, marked as approximate by the overlay — the player is never left without odds. Whenever
 * the composition itself cannot be proven, the view is `unavailable` and the overlay shows no
 * numbers:
 *
 * - no active deck, or a game after the first of a match whose sideboarding was not seen (the
 *   main deck of games 2+ is known only from the player's own sideboarding answer, ADR-0025);
 * - the game was not observed from its opening hand (bottomed cards unknown);
 * - the deck does not match what the server shows (size, or more copies than the list holds);
 * - a card is in flight (cast, being paid for) and the library changed meanwhile.
 *
 * London mulligan: the cards put back after keeping go to the bottom; they are identified by
 * comparing the hands before and after, and excluded from the next draws while still there.
 */

export type LibraryUnavailableReason =
  | 'no-deck'
  | 'not-game-one'
  | 'attached-late'
  | 'deck-mismatch'
  | 'waiting';

export type LibraryView =
  | {
      /** 'approximate' = exact composition, partly known order: odds as if it were random. */
      readonly status: 'exact' | 'approximate';
      readonly librarySize: number;
      /** Cards that can be drawn next (name, copies), each order equally likely. */
      readonly pool: ReadonlyArray<readonly [name: string, copies: number]>;
    }
  | { readonly status: 'unavailable'; readonly reason: LibraryUnavailableReason };

/** Main deck as name → copies. */
export type Decklist = ReadonlyMap<string, number>;

type OwnCards = Extract<PublicGameMessage, { kind: 'own-cards' }>;
type LibraryTouched = Extract<PublicGameMessage, { kind: 'library-touched' }>;

interface Snapshot {
  readonly known: ReadonlyMap<number, string>;
  readonly hand: ReadonlySet<number>;
  readonly librarySize: number;
  readonly complete: boolean;
}

const unavailable = (reason: LibraryUnavailableReason): LibraryView => ({ status: 'unavailable', reason });

export class OwnLibraryTracker {
  private gameNumber = 1;
  private started = false;
  private kept = false;
  /** Known + library at the first snapshot, or null if the game was joined after it began. */
  private startTotal: number | null = null;
  private seenSnapshot = false;
  /** Something made part of the library's order known this game (odds become approximate). */
  private orderKnown = false;
  private pendingBottoms = 0;
  private readonly bottoms = new Map<number, string>();
  private readonly revealed = new Set<number>();
  private latest: Snapshot | null = null;
  /** Last snapshot where every own card was accounted for (known + library = deck). */
  private consistent: Snapshot | null = null;

  /**
   * The game seen in a full state or GAME_STARTED (`turnNumber` 0 = not begun). Starts over on a
   * new game number, or on a game that begins again after this one had begun (rematch).
   */
  enterGame(gameNumber: number, turnNumber: number | null): void {
    if (gameNumber !== this.gameNumber || (this.started && turnNumber === 0)) this.reset(gameNumber);
    if (turnNumber !== null && turnNumber >= 1) this.started = true;
  }

  private reset(gameNumber: number): void {
    this.gameNumber = gameNumber;
    this.started = false;
    this.kept = false;
    this.startTotal = null;
    this.seenSnapshot = false;
    this.orderKnown = false;
    this.pendingBottoms = 0;
    this.bottoms.clear();
    this.revealed.clear();
    this.latest = null;
    this.consistent = null;
  }

  /** The viewer kept their opening hand: cards put back from now until turn 1 are bottomed. */
  handKept(): void {
    this.kept = true;
  }

  /** Turn 1 (or later) began: the opening phase is over. */
  turnBegan(): void {
    this.started = true;
  }

  /** A card entered the viewer's library, or cards were revealed (viewer's seat only). */
  touched(event: LibraryTouched): void {
    if (event.reason === 'revealed') {
      if (event.cardIds.length === 0) this.orderKnown = true;
      for (const id of event.cardIds) this.revealed.add(id);
      return;
    }
    if (this.kept && !this.started && event.fromZone === 'Hand') this.pendingBottoms++;
    else if (this.started || this.kept) this.orderKnown = true;
    // Before keeping, a card going back is a mulligan: the library is shuffled again (random).
  }

  /** A full state with the viewer's own cards. */
  observe(own: OwnCards): void {
    const known = new Map(own.cards.map((c) => [c.id, c.name] as const));
    const hand = new Set(own.cards.filter((c) => c.zone === 'hand').map((c) => c.id));
    const snapshot: Snapshot = { known, hand, librarySize: own.librarySize, complete: own.complete };

    if (!this.seenSnapshot) {
      this.seenSnapshot = true;
      this.startTotal = this.started ? null : known.size + own.librarySize;
    }

    if (this.pendingBottoms > 0 && this.latest) {
      const missing = [...this.latest.hand].filter((id) => !known.has(id));
      if (missing.length === this.pendingBottoms) {
        for (const id of missing) this.bottoms.set(id, this.latest.known.get(id) ?? '');
        this.pendingBottoms = 0;
      } else if (missing.length > 0) {
        this.orderKnown = true;
        this.pendingBottoms = 0;
      }
      // Nothing left the hand yet: the put-back is still in flight, keep waiting.
    }

    for (const id of [...this.revealed]) if (known.has(id)) this.revealed.delete(id);

    this.latest = snapshot;
    if (this.startTotal !== null && known.size + own.librarySize === this.startTotal)
      this.consistent = snapshot;
  }

  /**
   * The player's own cards outside the library right now (latest full state of this game), as
   * name → copies: what they drew, played or lost. Empty before the first state of a game.
   */
  outside(): ReadonlyMap<string, number> {
    const counts = new Map<string, number>();
    for (const name of this.latest?.known.values() ?? []) counts.set(name, (counts.get(name) ?? 0) + 1);
    return counts;
  }

  /**
   * The library as it can be shown for the given deck (null = no deck). `sideboarded`: the deck is
   * the main deck the player submitted for this very game, so games after the first are exact too.
   */
  view(deck: Decklist | null, options: { readonly sideboarded?: boolean } = {}): LibraryView {
    if (!deck || deck.size === 0) return unavailable('no-deck');
    if (this.gameNumber !== 1 && options.sideboarded !== true) return unavailable('not-game-one');
    if (!this.latest) return unavailable('waiting');
    if (this.startTotal === null) return unavailable('attached-late');

    const deckSize = [...deck.values()].reduce((sum, n) => sum + n, 0);
    if (deckSize !== this.startTotal) return unavailable('deck-mismatch');
    if (!this.latest.complete) return unavailable('waiting');
    const approximate = this.orderKnown || this.revealed.size > 0 || this.pendingBottoms > 0;

    // A card in flight (cast, mana being paid) belongs to no zone for a moment. The library is
    // unchanged as long as its size is: reuse the last fully consistent snapshot, else wait.
    const latest = this.latest;
    const snap =
      latest.known.size + latest.librarySize === deckSize
        ? latest
        : this.consistent?.librarySize === latest.librarySize
          ? this.consistent
          : null;
    if (!snap) return unavailable('waiting');

    const library = new Map(deck);
    for (const name of snap.known.values()) {
      const left = (library.get(name) ?? 0) - 1;
      if (left < 0) return unavailable('deck-mismatch');
      library.set(name, left);
    }
    const bottom = new Map<string, number>();
    let bottomLeft = 0;
    for (const [id, name] of this.bottoms) {
      if (snap.known.has(id)) continue; // already drawn back from the bottom
      const left = (library.get(name) ?? 0) - 1;
      if (left < 0) return unavailable('deck-mismatch');
      library.set(name, left);
      bottom.set(name, (bottom.get(name) ?? 0) + 1);
      bottomLeft++;
    }
    const sorted = (m: Map<string, number>) =>
      [...m].filter(([, n]) => n > 0).sort(([a], [b]) => a.localeCompare(b));
    const pool = sorted(library);
    const poolSize = pool.reduce((sum, [, n]) => sum + n, 0);
    if (poolSize !== snap.librarySize - bottomLeft) return unavailable('deck-mismatch');
    // Only the bottomed cards are left: they are the next draws (in an order the player chose).
    if (poolSize === 0 && bottomLeft > 0)
      return { status: 'approximate', librarySize: snap.librarySize, pool: sorted(bottom) };
    return { status: approximate ? 'approximate' : 'exact', librarySize: snap.librarySize, pool };
  }
}
