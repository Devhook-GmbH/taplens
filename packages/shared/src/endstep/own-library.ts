import { cardFaceKeys } from '../metagame/card-key.ts';
import type { PublicGameMessage } from './protocol.ts';

/**
 * The viewer's own library for draw odds (ADR-0016, ADR-0028). Pure and DOM-free.
 *
 * The library is the active decklist minus every own card the server shows outside it (hand,
 * battlefield, graveyard, exile, stack — identified by per-game instance id). The odds of a card
 * are always its copies left / cards in the library. Positions are never tracked (manual moves in
 * the client make that fragile): once something made part of the order known — a card put into
 * the library after keeping (London mulligan bottom, scry, Brainstorm…) or one of its cards revealed
 * and not yet seen leaving it — the view is `approximate` (shown as ~X%) for the rest of the game.
 * Names (ADR-0031): a card shown outside the library is matched with the list's entry by any of its
 * faces, spelling folded ("Fire // Ice" = "Fire", a transformed card by the face it was first seen
 * with). Commander: the commanders in the command zone are cards of the deck; a list that leaves
 * them out gets them added.
 *
 * Whenever the library itself cannot be proven, the view is `unavailable` and the overlay shows no
 * numbers:
 *
 * - no active deck, or a game after the first of a match whose sideboarding was not seen (the
 *   main deck of games 2+ is known only from the player's own sideboarding answer, ADR-0025);
 * - the game was not observed from its opening hand;
 * - the deck does not match what the server shows (size, or more copies than the list holds);
 * - a card is in flight (cast, being paid for) and the library changed meanwhile.
 */

export type LibraryUnavailableReason =
  | 'no-deck'
  | 'not-game-one'
  | 'attached-late'
  | 'deck-mismatch'
  | 'waiting';

export type LibraryView =
  | {
      /** 'approximate' = the order is partly known: the same odds, shown with a "~". */
      readonly status: 'exact' | 'approximate';
      readonly librarySize: number;
      /** Cards in the library (name, copies): odds = copies / librarySize. */
      readonly pool: ReadonlyArray<readonly [name: string, copies: number]>;
    }
  | { readonly status: 'unavailable'; readonly reason: LibraryUnavailableReason };

/** Main deck as name → copies. */
export type Decklist = ReadonlyMap<string, number>;

type OwnCards = Extract<PublicGameMessage, { kind: 'own-cards' }>;
type LibraryTouched = Extract<PublicGameMessage, { kind: 'library-touched' }>;

interface Snapshot {
  readonly known: ReadonlyMap<number, string>;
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
  /** Own cards revealed and not yet seen outside the library (only decides the "~"). */
  private readonly revealed = new Set<number>();
  private latest: Snapshot | null = null;
  /** Last snapshot where every own card was accounted for (known + library = deck). */
  private consistent: Snapshot | null = null;
  /** The name each own card was first seen under this game (a transformed card keeps its front). */
  private readonly names = new Map<number, string>();
  /** Own cards seen in the command zone this game (Commander), by instance id. */
  private readonly commanders = new Map<number, string>();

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
    this.revealed.clear();
    this.latest = null;
    this.consistent = null;
    this.names.clear();
    this.commanders.clear();
  }

  /** The viewer kept their opening hand: a card put back from now on makes the order known. */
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
    // Before keeping, a card going back is a mulligan: the library is shuffled again (random).
    if (this.started || this.kept) this.orderKnown = true;
  }

  /** A full state with the viewer's own cards. */
  observe(own: OwnCards): void {
    for (const { id, name, zone } of own.cards) {
      if (!this.names.has(id)) this.names.set(id, name);
      if (zone === 'command') this.commanders.set(id, this.names.get(id) ?? name);
    }
    const known = new Map(own.cards.map((c) => [c.id, this.names.get(c.id) ?? c.name] as const));
    const snapshot: Snapshot = { known, librarySize: own.librarySize, complete: own.complete };

    if (!this.seenSnapshot) {
      this.seenSnapshot = true;
      this.startTotal = this.started ? null : known.size + own.librarySize;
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

    const library = new Map(deck);
    const entries = new Map<string, string>();
    const learn = (name: string) => {
      for (const key of cardFaceKeys(name)) if (!entries.has(key)) entries.set(key, name);
    };
    const entry = (name: string) =>
      cardFaceKeys(name)
        .map((key) => entries.get(key))
        .find(Boolean);
    // Exact spellings first, then other faces: an entry never loses its own name to another's face.
    for (const name of deck.keys()) entries.set(cardFaceKeys(name)[0] ?? name, name);
    for (const name of deck.keys()) learn(name);
    for (const name of this.commanders.values())
      if (!entry(name)) {
        library.set(name, 1);
        learn(name);
      }
    const deckSize = [...library.values()].reduce((sum, n) => sum + n, 0);
    if (deckSize !== this.startTotal) return unavailable('deck-mismatch');
    if (!this.latest.complete) return unavailable('waiting');
    const approximate = this.orderKnown || this.revealed.size > 0;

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

    for (const shown of snap.known.values()) {
      const name = entry(shown);
      const left = (name === undefined ? 0 : (library.get(name) ?? 0)) - 1;
      if (name === undefined || left < 0) return unavailable('deck-mismatch');
      library.set(name, left);
    }
    const pool = [...library].filter(([, n]) => n > 0).sort(([a], [b]) => a.localeCompare(b));
    if (pool.reduce((sum, [, n]) => sum + n, 0) !== snap.librarySize) return unavailable('deck-mismatch');
    return { status: approximate ? 'approximate' : 'exact', librarySize: snap.librarySize, pool };
  }
}
