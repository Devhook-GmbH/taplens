import { GAME_SELECTORS, type GameSelectors, isGameContractMapped } from '@taplens/shared/endstep';

export type DetectorState =
  | { readonly kind: 'unmapped' }
  /** Selectors are mapped but no longer valid/usable on this page (site changed). */
  | { readonly kind: 'contract-broken'; readonly reason: string }
  | { readonly kind: 'idle' }
  | { readonly kind: 'in-game'; readonly opponentCards: readonly string[] };

type Listener = (state: DetectorState) => void;

/**
 * Observes the game client's DOM and emits high-level state changes (Observer pattern).
 * It never guesses: with an unmapped selector contract it reports `unmapped` and stays passive.
 */
export class MatchDetector {
  private readonly listeners = new Set<Listener>();
  private observer: MutationObserver | undefined;
  private state: DetectorState;
  private scheduled = false;

  constructor(
    private readonly root: ParentNode & Node,
    private readonly selectors: GameSelectors = GAME_SELECTORS,
  ) {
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
    if (this.state.kind === 'unmapped' || this.observer) return;
    this.observer = new MutationObserver(() => this.schedule());
    this.observer.observe(this.root, { childList: true, subtree: true, characterData: true });
    this.evaluate();
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = undefined;
    this.listeners.clear();
  }

  /** Coalesce bursts of mutations into a single evaluation per microtask. */
  private schedule(): void {
    if (this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      this.evaluate();
    });
  }

  private evaluate(): void {
    const next = this.read();
    if (JSON.stringify(next) === JSON.stringify(this.state)) return;
    this.state = next;
    if (next.kind === 'contract-broken') {
      // Stop observing: a broken contract would otherwise re-throw on every DOM mutation.
      this.observer?.disconnect();
      this.observer = undefined;
    }
    for (const listener of this.listeners) listener(next);
  }

  private read(): DetectorState {
    const { board, opponentCardZones } = this.selectors;
    if (!board || !opponentCardZones) return { kind: 'unmapped' };
    try {
      if (!this.root.querySelector(board)) return { kind: 'idle' };
      return {
        kind: 'in-game',
        opponentCards: [...this.root.querySelectorAll(opponentCardZones)]
          .map((el) => el.getAttribute('aria-label') ?? el.textContent?.trim() ?? '')
          .filter(Boolean),
      };
    } catch (error) {
      // Invalid selector syntax (SyntaxError) or a hostile DOM: degrade, never throw into the page.
      return { kind: 'contract-broken', reason: error instanceof Error ? error.name : 'unknown' };
    }
  }
}
