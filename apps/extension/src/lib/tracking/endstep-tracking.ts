import type { Match } from '@taplens/shared';
import { EndstepMatchTracker, type GameSnapshot } from '@taplens/shared/endstep/tracker';
import type { DetectorState, MatchDetector } from '../detection/match-detector';
import { listenToTap } from '../tap/bridge-listener';

/** Read-only view of the game in progress, for the overlay. */
export interface GameStore {
  readonly current: GameSnapshot | null;
  subscribe(listener: (game: GameSnapshot | null) => void): () => void;
}

export interface EndstepTrackingDeps {
  readonly win: Window;
  readonly detector: MatchDetector;
  readonly saveMatch: (match: Match) => Promise<void>;
  readonly report: (level: 'info' | 'warn' | 'error', code: string, message: string) => void;
  readonly now?: () => Date;
  readonly newId?: () => string;
}

/**
 * Composition of the endstep.cc adapter in the isolated content script: bridge messages and the DOM
 * detector feed the match tracker; completed matches go to local history (background, IndexedDB).
 */
export const createEndstepTracking = (
  deps: EndstepTrackingDeps,
): { game: GameStore; dispose: () => void } => {
  const listeners = new Set<(game: GameSnapshot | null) => void>();
  let current: GameSnapshot | null = null;
  let disabled = false;

  const publish = () => {
    const next = tracker.game;
    if (JSON.stringify(next) === JSON.stringify(current)) return;
    current = next;
    for (const listener of listeners) listener(current);
  };

  const tracker = new EndstepMatchTracker(
    {
      now: deps.now ?? (() => new Date()),
      newId: deps.newId ?? (() => crypto.randomUUID()),
    },
    (event) => {
      if (event.type !== 'match-completed') return;
      deps
        .saveMatch(event.match)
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
      current = null;
      for (const listener of listeners) listener(null);
    },
  });

  return {
    game: {
      get current() {
        return current;
      },
      subscribe(listener) {
        listeners.add(listener);
        listener(current);
        return () => listeners.delete(listener);
      },
    },
    dispose() {
      unsubscribe();
      stopListening();
      listeners.clear();
    },
  };
};
