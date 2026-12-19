import type { OwnCard } from './protocol.ts';

/**
 * The viewer's opening hand, mulligans and the cards that went through their hand, for the deck
 * deep dive (ADR-0058). Pure and DOM-free; fed by the tracker with the viewer's own messages only.
 *
 * The stream (ADR-0016) sends full states with the viewer's hand by name and per-game instance ids
 * stable across zones, in this order: deal → state → HAND_KEPT {amount} → London mulligan bottom
 * (Hand → Library, no name, no id) → HAND_SETTLED {amount, mulligans} → turn 1. A state does not
 * follow every move (the recorded capture has none between the bottom and the opponent's turn 1).
 *
 * - Opening hand: the hand ids at the moment of keeping (H₀) minus the cards put back. In the first
 *   later state where exactly `amount` of H₀ are outside the library, those are the opening hand:
 *   the bottomed ones are back in the library, a card drawn since has an id outside H₀, a land
 *   already played from it still counts. Without H₀ (a game joined after keeping) never recorded.
 * - In hand: every own card seen in the hand from the opening hand on (drawn, or put into the hand
 *   by an effect), never a card fetched onto the battlefield or a hand mulliganed away. Reported
 *   only once the opening hand is known, so a game joined late never reads as "not drawn".
 * - Mulligans: the client's own count (HAND_SETTLED).
 */
export class OpeningHandCapture {
  private gameNumber = 1;
  /** A turn began before the viewer was seen keeping: the opening hand cannot be known. */
  private joinedLate = false;
  private keptSize: number | null = null;
  /** The viewer's hand when they kept (H₀), id → name. */
  private atKeep: ReadonlyMap<number, string> | null = null;
  private latest: readonly OwnCard[] | null = null;
  /** The opening hand once known (names, one per card); the session keeps the first it gets. */
  opening: string[] | null = null;
  /** The client's mulligan count once known. */
  mulligans: number | null = null;

  /** Same semantics as OwnLibraryTracker.enterGame: a new game number, or a rematch, starts over. */
  enterGame(gameNumber: number, turnNumber: number | null): void {
    const begun = turnNumber !== null && turnNumber >= 1;
    if (gameNumber !== this.gameNumber || (turnNumber === 0 && (this.atKeep || this.joinedLate)))
      this.reset(gameNumber);
    if (begun && !this.atKeep) this.joinedLate = true;
  }

  private reset(gameNumber: number): void {
    this.gameNumber = gameNumber;
    this.joinedLate = false;
    this.keptSize = null;
    this.atKeep = null;
    this.latest = null;
    this.opening = null;
    this.mulligans = null;
  }

  /** The viewer kept (HAND_KEPT); `handSize` = the hand once the bottom is done, if the client said. */
  kept(handSize: number | undefined): void {
    if (handSize !== undefined) this.keptSize = handSize;
    this.markKeep();
    this.lock();
  }

  /** Mulligans over for the viewer (HAND_SETTLED). */
  settled(handSize: number, mulligans: number): void {
    this.keptSize = handSize;
    this.mulligans = mulligans;
    this.markKeep();
    this.lock();
  }

  /** A turn began: without a keep seen first, this game's opening hand is out of reach. */
  turnBegan(): void {
    if (!this.atKeep) this.joinedLate = true;
  }

  /**
   * A full state with the viewer's own cards. Returns the names in hand to record for this game
   * (null while the opening hand is not known, or never will be).
   */
  observe(cards: readonly OwnCard[]): string[] | null {
    this.latest = cards;
    this.lock();
    return this.opening && cards.filter((c) => c.zone === 'hand').map((c) => c.name);
  }

  private markKeep(): void {
    if (this.atKeep || this.joinedLate || !this.latest) return;
    this.atKeep = new Map(this.latest.filter((c) => c.zone === 'hand').map((c) => [c.id, c.name] as const));
  }

  private lock(): void {
    const atKeep = this.atKeep;
    if (this.opening || !atKeep || this.keptSize === null || !this.latest) return;
    const kept = this.latest.filter((c) => atKeep.has(c.id));
    // Names as they were in hand (a double-faced card may show its other face on the battlefield).
    if (kept.length === this.keptSize) this.opening = kept.map((c) => atKeep.get(c.id) ?? c.name);
  }
}
