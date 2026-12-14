import {
  GAME_ATTRIBUTES,
  GAME_SELECTORS,
  type GameSelectors,
  isGameContractMapped,
} from '@taplens/shared/endstep';

export type DetectorState =
  | { readonly kind: 'unmapped' }
  /** Hooks are mapped but unusable on this page (site changed): passive until reload. */
  | { readonly kind: 'contract-broken'; readonly reason: string }
  | { readonly kind: 'idle' }
  /**
   * A game screen is mounted; `viewerSeat` is the player's own seat index, when readable.
   * `spectator`: the page says the viewer is watching someone else's game (never recorded).
   */
  | { readonly kind: 'in-game'; readonly viewerSeat: string | null; readonly spectator: boolean };

type Listener = (state: DetectorState) => void;

export interface DetectorOptions {
  /** Batches DOM work to the next frame (default: requestAnimationFrame, timers as a fallback). */
  readonly schedule?: (callback: () => void) => void;
  /** Frames to keep looking for the game screen after game activity before giving up. */
  readonly maxLookupFrames?: number;
}

const SEAT = /^[0-7]$/;
const defaultSchedule = (callback: () => void) =>
  typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame(() => callback())
    : setTimeout(callback, 16);

/**
 * Knows whether a game screen is mounted and which seat is the viewer's (ADR-0015). Everything else
 * about the game comes from the protocol tap. Zero lag by construction: no observer on the document,
 * no polling. One query at start; after that it only looks for the game screen when the tap reports
 * game activity, then observes nothing but that subtree (seat attributes) and its parent's direct
 * children (removal), batching to one evaluation per animation frame. It never guesses: an unmapped
 * contract keeps it passive; a broken one stops it.
 */
export class MatchDetector {
  private readonly listeners = new Set<Listener>();
  private readonly schedule: (callback: () => void) => void;
  private readonly maxLookupFrames: number;
  private state: DetectorState;
  private gameRoot: Element | null = null;
  private inner: MutationObserver | undefined;
  private outer: MutationObserver | undefined;
  private evaluationQueued = false;
  private lookupFramesLeft = 0;
  private started = false;

  constructor(
    private readonly root: ParentNode,
    private readonly selectors: GameSelectors = GAME_SELECTORS,
    options: DetectorOptions = {},
  ) {
    this.schedule = options.schedule ?? defaultSchedule;
    this.maxLookupFrames = options.maxLookupFrames ?? 120;
    this.state = isGameContractMapped(selectors) ? { kind: 'idle' } : { kind: 'unmapped' };
  }

  get current(): DetectorState {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  start(): void {
    if (this.started || this.state.kind === 'unmapped') return;
    this.started = true;
    this.lookup(); // the game may already be on screen (page opened on /game/…)
  }

  /** The tap saw game traffic: make sure the game screen is attached (looks once per frame). */
  noteGameActivity(): void {
    if (!this.started || this.gameRoot || this.state.kind === 'contract-broken') return;
    if (this.lookupFramesLeft > 0) return; // a lookup is already scheduled
    this.lookupFramesLeft = this.maxLookupFrames;
    this.schedule(() => this.lookupLoop());
  }

  stop(): void {
    this.detach();
    this.started = false;
    this.lookupFramesLeft = 0;
    this.listeners.clear();
  }

  private lookupLoop(): void {
    if (!this.started || this.gameRoot) return;
    if (this.lookup()) return;
    this.lookupFramesLeft -= 1;
    if (this.lookupFramesLeft > 0) this.schedule(() => this.lookupLoop());
  }

  /** One query for the game screen; attaches when found. */
  private lookup(): boolean {
    const found = this.query(this.root, this.selectors.gameRoot);
    if (found === undefined) return true; // contract broken: stop looking
    if (!found) return false;
    this.attach(found);
    return true;
  }

  private attach(gameRoot: Element): void {
    this.gameRoot = gameRoot;
    this.lookupFramesLeft = 0;
    this.inner = new MutationObserver(() => this.queueEvaluation());
    this.inner.observe(gameRoot, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [...GAME_ATTRIBUTES],
    });
    if (gameRoot.parentNode) {
      this.outer = new MutationObserver(() => this.queueEvaluation());
      this.outer.observe(gameRoot.parentNode, { childList: true });
    }
    this.evaluate();
  }

  private detach(): void {
    this.inner?.disconnect();
    this.outer?.disconnect();
    this.inner = undefined;
    this.outer = undefined;
    this.gameRoot = null;
  }

  private queueEvaluation(): void {
    if (this.evaluationQueued) return;
    this.evaluationQueued = true;
    this.schedule(() => {
      this.evaluationQueued = false;
      this.evaluate();
    });
  }

  private evaluate(): void {
    const gameRoot = this.gameRoot;
    if (!gameRoot) return;
    if (!gameRoot.isConnected) {
      this.detach();
      this.emit({ kind: 'idle' });
      return;
    }
    const own = this.query(gameRoot, this.selectors.ownBoard);
    if (own === undefined) return;
    const seat = own?.getAttribute('data-board-seat') ?? null;
    const spectator = this.matches(gameRoot, this.selectors.spectatorRoot);
    if (spectator === undefined) return;
    this.emit({
      kind: 'in-game',
      // A spectator has no seat: never hand one out, whatever the board shows.
      viewerSeat: !spectator && seat !== null && SEAT.test(seat) ? seat : null,
      spectator,
    });
  }

  /** querySelector that degrades instead of throwing: `undefined` = contract broken (now stopped). */
  private query(scope: ParentNode, selector: string | null): Element | null | undefined {
    if (!selector) return null;
    try {
      return scope.querySelector(selector);
    } catch (error) {
      this.detach();
      this.emit({ kind: 'contract-broken', reason: error instanceof Error ? error.name : 'unknown' });
      return undefined;
    }
  }

  /** Element.matches that degrades like `query`: `undefined` = contract broken (now stopped). */
  private matches(element: Element, selector: string | null): boolean | undefined {
    if (!selector) return false;
    try {
      return element.matches(selector);
    } catch (error) {
      this.detach();
      this.emit({ kind: 'contract-broken', reason: error instanceof Error ? error.name : 'unknown' });
      return undefined;
    }
  }

  private emit(next: DetectorState): void {
    const same =
      next.kind === this.state.kind &&
      (next.kind !== 'in-game' ||
        (this.state.kind === 'in-game' &&
          this.state.viewerSeat === next.viewerSeat &&
          this.state.spectator === next.spectator));
    if (same) return;
    this.state = next;
    for (const listener of this.listeners) listener(next);
  }
}
