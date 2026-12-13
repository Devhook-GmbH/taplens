import type { Match } from '@taplens/shared';
import { EndstepMatchTracker, type GameSnapshot } from '@taplens/shared/endstep/tracker';
import type { DetectorState, MatchDetector } from '../detection/match-detector';
import { listenToTap } from '../tap/bridge-listener';

/** Read-only view of a value that changes over time (game in progress, pending confirmation). */
export interface Store<T> {
  readonly current: T;
  subscribe(listener: (value: T) => void): () => void;
}
/** The game in progress, for the overlay. */
export type GameStore = Store<GameSnapshot | null>;

/** A completed match waiting for the player to confirm the opponent archetype (Step 5). */
export interface PendingConfirmation {
  readonly matchId: string;
  readonly opponentCards: readonly string[];
}

const createStore = <T>(initial: T) => {
  let current = initial;
  const listeners = new Set<(value: T) => void>();
  const store: Store<T> = {
    get current() {
      return current;
    },
    subscribe(listener) {
      listeners.add(listener);
      listener(current);
      return () => listeners.delete(listener);
    },
  };
  return {
    store,
    set(next: T) {
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      current = next;
      for (const listener of listeners) listener(current);
    },
    clear: () => listeners.clear(),
  };
};

export interface EndstepTrackingDeps {
  readonly win: Window;
  readonly detector: MatchDetector;
  readonly saveMatch: (match: Match) => Promise<void>;
  /** Stores the confirmed opponent archetype of a saved match (background). */
  readonly setArchetype?: (matchId: string, opponentArchetypeId: string) => Promise<void>;
  readonly report: (level: 'info' | 'warn' | 'error', code: string, message: string) => void;
  readonly now?: () => Date;
  readonly newId?: () => string;
}

export interface EndstepTracking {
  readonly game: GameStore;
  readonly confirmation: Store<PendingConfirmation | null>;
  /** Confirms the opponent archetype of the pending match, then closes the question. */
  confirm(opponentArchetypeId: string): Promise<void>;
  /** Closes the question without an answer. */
  dismiss(): void;
  dispose(): void;
}

/**
 * Composition of the endstep.cc adapter in the isolated content script: bridge messages and the DOM
 * detector feed the match tracker; completed matches go to local history (background, IndexedDB),
 * then the player may confirm the opponent archetype.
 */
export const createEndstepTracking = (deps: EndstepTrackingDeps): EndstepTracking => {
  const game = createStore<GameSnapshot | null>(null);
  const confirmation = createStore<PendingConfirmation | null>(null);
  let disabled = false;

  const publish = () => {
    const next = tracker.game;
    if (next?.phase === 'playing') confirmation.set(null); // a new match began: the question expired
    game.set(next);
  };

  const tracker = new EndstepMatchTracker(
    {
      now: deps.now ?? (() => new Date()),
      newId: deps.newId ?? (() => crypto.randomUUID()),
    },
    (event) => {
      if (event.type !== 'match-completed') return;
      const { match } = event;
      deps
        .saveMatch(match)
        .then(() =>
          confirmation.set({
            matchId: match.id,
            opponentCards: [...new Set(match.games.flatMap((g) => g.opponentCardsSeen))],
          }),
        )
        .catch(() => deps.report('error', 'match.save-failed', 'completed match could not be saved'));
    },
  );

  let previous: DetectorState = deps.detector.current;
  const unsubscribe = deps.detector.subscribe((state) => {
    if (disabled) return;
    if (state.kind === 'in-game' && state.viewerSeat !== null) tracker.setViewerSeat(state.viewerSeat);
    if (previous.kind === 'in-game' && state.kind !== 'in-game') tracker.left();
    previous = state;
    publish();
  });

  const stopListening = listenToTap(deps.win, {
    onMessages(messages) {
      if (disabled) return;
      deps.detector.noteGameActivity();
      for (const message of messages) tracker.handle(message);
      publish();
    },
    onUnsupportedProtocol() {
      if (disabled) return;
      disabled = true; // graceful degradation: no tracking, no console noise, one diagnostic line
      deps.report(
        'warn',
        'tap.protocol-unsupported',
        'game protocol version not supported; tracking disabled',
      );
      game.set(null);
      confirmation.set(null);
    },
  });

  return {
    game: game.store,
    confirmation: confirmation.store,
    async confirm(opponentArchetypeId) {
      const pending = confirmation.store.current;
      confirmation.set(null);
      if (!pending || !deps.setArchetype) return;
      await deps
        .setArchetype(pending.matchId, opponentArchetypeId)
        .catch(() => deps.report('error', 'match.archetype-failed', 'opponent archetype could not be saved'));
    },
    dismiss() {
      confirmation.set(null);
    },
    dispose() {
      unsubscribe();
      stopListening();
      game.clear();
      confirmation.clear();
    },
  };
};
