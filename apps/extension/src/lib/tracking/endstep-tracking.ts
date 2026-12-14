import type { Match } from '@taplens/shared';
import type { BridgeExternalDeck } from '@taplens/shared/endstep/bridge';
import type { Decklist, LibraryView } from '@taplens/shared/endstep/own-library';
import { EndstepMatchTracker, type GameSnapshot, type SpectatedGame } from '@taplens/shared/endstep/tracker';
import type { DetectorState, MatchDetector } from '../detection/match-detector';
import { listenToTap } from '../tap/bridge-listener';

/** Read-only view of a value that changes over time (game in progress, pending confirmation). */
export interface Store<T> {
  readonly current: T;
  subscribe(listener: (value: T) => void): () => void;
}
/** The game in progress, for the overlay. */
export type GameStore = Store<GameSnapshot | null>;
/** The viewer's library for exact draw odds (ADR-0016), for the overlay. */
export type LibraryStore = Store<LibraryView>;
/** The game being watched in spectator mode (null when playing): shown, never recorded. */
export type SpectatorStore = Store<SpectatedGame | null>;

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
  /** Main deck of the active deck (background), or null without one. */
  readonly activeDeck?: () => Promise<ReadonlyArray<{ name: string; count: number }> | null>;
  /** Calls back when the player picks another active deck; returns an unsubscribe function. */
  readonly onActiveDeckChange?: (callback: () => void) => () => void;
  /** Stores the viewer's own saved decks read from the client (background, ADR-0022). */
  readonly syncDeckLibrary?: (decks: readonly BridgeExternalDeck[]) => Promise<unknown>;
  readonly now?: () => Date;
  readonly newId?: () => string;
}

export interface EndstepTracking {
  readonly game: GameStore;
  readonly library: LibraryStore;
  readonly spectator: SpectatorStore;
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
 *
 * Spectator mode (the page or the stream says the viewer is not playing): nothing leaves the content
 * script — no match to save (hence no deck catalogued, no sync, no archetype question, no telemetry),
 * no saved-decks sync; the overlay only shows the public cards of the game being watched.
 */
export const createEndstepTracking = (deps: EndstepTrackingDeps): EndstepTracking => {
  const game = createStore<GameSnapshot | null>(null);
  const confirmation = createStore<PendingConfirmation | null>(null);
  const library = createStore<LibraryView>({ status: 'unavailable', reason: 'no-deck' });
  const spectator = createStore<SpectatedGame | null>(null);
  let disabled = false;
  /** The page itself says the viewer is spectating (the stream may say so too, via the tracker). */
  let pageSaysSpectator = false;
  const spectating = () => pageSaysSpectator || tracker.isSpectating;
  let spectatorReported = false;
  let deck: Decklist | null = null;
  let deckRequest = 0;

  const publish = () => {
    const previousGame = game.store.current;
    const next = tracker.game;
    if (next?.phase === 'playing') confirmation.set(null); // a new match began: the question expired
    game.set(next);
    library.set(tracker.libraryView(deck));
    spectator.set(tracker.spectated);
    if (spectating()) {
      confirmation.set(null);
      if (!spectatorReported)
        deps.report('info', 'tracking.spectator', 'spectator mode: this match is not recorded');
      spectatorReported = true;
    } else spectatorReported = false;
    // A new game: read the active deck again (the player may have switched decks in between).
    if (
      next?.phase === 'playing' &&
      (previousGame?.phase !== 'playing' || previousGame.gameNumber !== next.gameNumber)
    )
      refreshDeck();
  };

  /** Latest answer wins; a failed read means "no deck" (no odds), never a guess. */
  const refreshDeck = () => {
    if (!deps.activeDeck) return;
    const request = ++deckRequest;
    deps
      .activeDeck()
      .catch(() => null)
      .then((entries) => {
        if (request !== deckRequest || disabled) return;
        deck = entries ? new Map(entries.map(({ name, count }) => [name, count])) : null;
        library.set(tracker.libraryView(deck));
      });
  };

  const tracker = new EndstepMatchTracker(
    {
      now: deps.now ?? (() => new Date()),
      newId: deps.newId ?? (() => crypto.randomUUID()),
    },
    (event) => {
      // Second lock: a spectated match never reaches storage, whatever the session emitted.
      if (event.type !== 'match-completed' || spectating()) return;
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
    if (state.kind === 'in-game' && state.spectator) {
      pageSaysSpectator = true;
      tracker.setSpectator();
    } else if (state.kind === 'in-game' && state.viewerSeat !== null) tracker.setViewerSeat(state.viewerSeat);
    if (previous.kind === 'in-game' && state.kind !== 'in-game') {
      tracker.left();
      pageSaysSpectator = false;
    }
    previous = state;
    publish();
  });

  refreshDeck();
  const stopWatchingDeck = deps.onActiveDeckChange?.(refreshDeck) ?? (() => undefined);

  const stopListening = listenToTap(deps.win, {
    onMessages(messages) {
      if (disabled) return;
      deps.detector.noteGameActivity();
      for (const message of messages) tracker.handle(message);
      publish();
    },
    onDeckLibrary(decks) {
      // Independent of game tracking: the deck list is read on the client's deck pages too. Never
      // while spectating: a deck list seen then may be another player's.
      if (!deps.syncDeckLibrary || decks.length === 0 || spectating()) return;
      deps
        .syncDeckLibrary(decks)
        .catch(() => deps.report('warn', 'decks.sync-failed', 'saved decks could not be synced'));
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
      spectator.set(null);
      library.set({ status: 'unavailable', reason: 'waiting' });
    },
  });

  return {
    game: game.store,
    library: library.store,
    spectator: spectator.store,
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
      stopWatchingDeck();
      game.clear();
      library.clear();
      spectator.clear();
      confirmation.clear();
    },
  };
};
