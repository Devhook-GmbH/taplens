import {
  type CardEntry,
  type DeckBadge,
  type Format,
  type LandTypes,
  type Match,
  type MatchDraft,
  mergeLandTypes,
} from '@taplens/shared';
import {
  BRIDGE_SOURCE,
  BRIDGE_VERSION,
  type BridgeDeckIndexEntry,
  type BridgeExternalDeck,
  READ_DECKS_KIND,
  READ_RATING_KIND,
  TAP_HELLO_KIND,
} from '@taplens/shared/endstep/bridge';
import type { Decklist, LibraryView } from '@taplens/shared/endstep/own-library';
import { EndstepMatchTracker, type GameSnapshot, type SpectatedGame } from '@taplens/shared/endstep/tracker';
import type { DetectorState, MatchDetector } from '../detection/match-detector';
import type { RivalryView } from '../overlay/view-model';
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

/** The player's deck as the background resolved it: a saved deck, and the list in play. */
export interface ResolvedDeck {
  readonly deckId: string;
  readonly name: string;
  readonly format: Format;
  readonly badge: DeckBadge;
  readonly link: 'exact' | 'variant' | 'detected';
  readonly revisionId?: string;
  /** The deck's main list as saved (current revision applied). */
  readonly mainboard: readonly CardEntry[];
}

/** The deck the player picked in the popup. */
export interface ActiveDeck {
  readonly id: string;
  readonly name: string;
  readonly format: Format;
  readonly mainboard: readonly CardEntry[];
}

/**
 * The player's deck for the overlay's left column (ADR-0025), by priority: the list the game client
 * showed (registered for the match, or submitted when sideboarding), the deck picked in the popup,
 * the saved deck the cards seen so far match. null = none yet: the overlay lists the cards seen.
 */
export interface OwnDeckState {
  readonly source: 'client' | 'active' | 'recognized';
  /** Saved deck (null while the client's list is being reconciled). */
  readonly deckId: string | null;
  readonly name: string | null;
  readonly format?: Format;
  readonly badge?: DeckBadge;
  /** The main deck of the game in progress. */
  readonly mainboard: readonly CardEntry[];
}
export type OwnDeckStore = Store<OwnDeckState | null>;

/**
 * A deck selected to play longer ago than this is not assumed to be this match's (ADR-0030): the
 * client's deck id then does not decide which saved deck the match is played with.
 */
export const SELECTED_DECK_TTL_MS = 6 * 3600_000;

/** How long a page joining a match waits for the background's draft before going on without. */
export const DRAFT_WAIT_MS = 2_000;
/** The draft of the match in progress is written at most this often (ADR-0060). */
export const DRAFT_EVERY_MS = 1_000;

/** A draft the background holds for this tab, or one of a closed tab (ADR-0060). */
export interface DraftHandle {
  readonly key: string;
  readonly draft: MatchDraft;
  readonly ageMs: number;
  /** This tab's own draft (a reload, an update); false = a closed tab's, claimed before it counts. */
  readonly own: boolean;
}

/** A live recognition is asked again only once this many new card names were seen. */
const RECOGNITION_STEP = 2;
/** Fewest own non-basic copies seen before a saved deck is looked for (MIN_EVIDENCE). */
const RECOGNITION_MIN = 5;

/** A completed match waiting for the player to confirm the opponent archetype (Step 5). */
export interface PendingConfirmation {
  readonly matchId: string;
  readonly opponentCards: readonly string[];
  /** The match format when known: the choices are ranked within it, as the saved default is. */
  readonly format?: Format;
  /** The opponent's commander(s), when seen (ADR-0046): they name the deck. */
  readonly commanders?: readonly string[];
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
  /** The deck picked in the popup (background), or null without one. */
  readonly activeDeck?: () => Promise<ActiveDeck | null>;
  /**
   * The background reconciles the deck the client showed with the saved decks (saving it, a
   * revision or a new deck) and answers which one it is (ADR-0025).
   */
  readonly captureDeck?: (input: {
    format: Format;
    mainboard: readonly CardEntry[];
    sideboard: readonly CardEntry[];
    /** The client's id of the deck the player selected to play, when recent (ADR-0030). */
    externalId?: string;
  }) => Promise<ResolvedDeck | null>;
  /** The saved deck the player's own cards seen so far match (nothing saved), or null. */
  readonly recognizeDeck?: (input: {
    format: Format;
    cards: readonly CardEntry[];
  }) => Promise<ResolvedDeck | null>;
  /** Calls back when the player picks another active deck; returns an unsubscribe function. */
  readonly onActiveDeckChange?: (callback: () => void) => () => void;
  /** Stores the viewer's own saved decks read from the client (background, ADR-0022). */
  readonly syncDeckLibrary?: (decks: readonly BridgeExternalDeck[]) => Promise<unknown>;
  /**
   * The viewer's deck list (no cards, ADR-0026): the background answers which saved decks are new
   * or changed, and the tap reads only those in full.
   */
  readonly indexDecks?: (decks: readonly BridgeDeckIndexEntry[]) => Promise<readonly string[]>;
  readonly now?: () => Date;
  readonly newId?: () => string;
  /**
   * The match in progress survives this page (ADR-0060): the background keeps a draft of it for the
   * tab that plays it. `takeDraft` = the draft of this tab (a reload, an update), else of a tab closed
   * meanwhile; the one taken is then claimed (it is this match) or released (it is not: the background
   * ends it as left). `saveDraft` and `clearDraft` keep this tab's draft up to date.
   */
  readonly takeDraft?: () => Promise<DraftHandle | null>;
  readonly claimDraft?: (key: string) => Promise<boolean>;
  readonly releaseDraft?: (key: string) => Promise<unknown>;
  readonly saveDraft?: (draft: MatchDraft) => Promise<unknown>;
  readonly clearDraft?: () => Promise<unknown>;
  /** Injected into a page already open (an install or update of the extension, ADR-0060). */
  readonly lateStart?: boolean;
  /** Adds what was learnt of the player's own cards' land types to the local memory (ADR-0062). */
  readonly learnLands?: (learnt: ReadonlyArray<readonly [string, boolean]>) => Promise<unknown>;
  /** The local memory of the player's land types, read once when the page starts (ADR-0062). */
  readonly landTypes?: () => Promise<LandTypes>;
  /** The keyed fingerprint of the opponent's username, from the background (ADR-0063). */
  readonly opponentKey?: (name: string) => Promise<string | null>;
  /** The record against that opponent from earlier matches (ADR-0063); null when never met. */
  readonly headToHead?: (opponentKey: string) => Promise<RivalryView | null>;
}

export interface EndstepTracking {
  readonly game: GameStore;
  readonly deck: OwnDeckStore;
  readonly library: LibraryStore;
  readonly spectator: SpectatorStore;
  readonly confirmation: Store<PendingConfirmation | null>;
  /** Which of the player's cards are lands: the local memory plus what this page learnt (ADR-0062). */
  readonly lands: Store<LandTypes>;
  /** The record against the opponent of the match in progress (ADR-0063); null when none. */
  readonly rivalry: Store<RivalryView | null>;
  /** Confirms the opponent archetype of the pending match, then closes the question. */
  /** Resolves true once the answer is saved with the match; false if it could not be. */
  confirm(opponentArchetypeId: string): Promise<boolean>;
  /** Closes the question without an answer. */
  dismiss(): void;
  /**
   * The opponent archetype the player set during the match (null = back to the estimate). Saved with
   * the match when it ends, so its sideboarding is remembered under that matchup even when the
   * post-match question is dismissed or expires (ADR-0030). No telemetry: only `confirm` sends any.
   */
  choose(opponentArchetypeId: string | null): void;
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
  const lands = createStore<LandTypes>({});
  const rivalry = createStore<RivalryView | null>(null);
  deps
    .landTypes?.()
    .then((stored) => lands.set(mergeLandTypes(stored, Object.entries(lands.store.current))))
    .catch(() => undefined); // basics, and what this page learns
  let disabled = false;
  /**
   * The tap of this page reports the viewer's own actions (ADR-0060). An older tap (a page loaded before
   * an update of the extension) never does: its matches are saved as before, unchecked.
   */
  let tapReportsActions = false;
  /**
   * The viewer sent a game action from this page since the last match ended: this tab plays the match
   * it shows. The client sends each match to every open tab of the account (on every device); a tab that
   * only shows it records nothing, so a match is saved once, by the tab that played it (ADR-0060).
   */
  let acted = false;
  /** The opponent archetype the player set during this match (`choose`), saved with it. */
  let chosen: string | null = null;
  /** The page itself says the viewer is spectating (the stream may say so too, via the tracker). */
  let pageSaysSpectator = false;
  const spectating = () => pageSaysSpectator || tracker.isSpectating;
  let spectatorReported = false;
  const ownDeck = createStore<OwnDeckState | null>(null);
  let active: ActiveDeck | null = null;
  let deckRequest = 0;
  /** The client's list last sent for reconciliation, and the answer. */
  let captureKey: string | null = null;
  let captured: ResolvedDeck | null = null;
  /** The client's id of the deck the player last selected to play, and when (ADR-0030). */
  let selected: { id: string; at: number } | null = null;
  const now = () => (deps.now ?? (() => new Date()))().getTime();
  /** Live recognition from the cards seen (no client list, no popup deck). */
  let recognized: ResolvedDeck | null = null;
  let recognizedAt = 0;
  let recognizing = false;

  const asMap = (entries: readonly CardEntry[]): Decklist =>
    new Map(entries.map(({ name, count }) => [name, count]));
  /** The list for odds besides the client's own (the tracker prefers that one). */
  const fallbackDeck = (): Decklist | null =>
    active
      ? asMap(active.mainboard)
      : recognized?.badge.kind === 'exact' || recognized?.badge.kind === 'synced'
        ? asMap(recognized.mainboard)
        : null;

  const deckState = (): OwnDeckState | null => {
    if (spectating()) return null;
    const client = tracker.currentMain;
    if (client)
      return {
        source: 'client',
        deckId: captured?.deckId ?? null,
        name: captured?.name ?? null,
        ...(captured ? { format: captured.format, badge: captured.badge } : {}),
        mainboard: client,
      };
    if (active)
      return {
        source: 'active',
        deckId: active.id,
        name: active.name,
        format: active.format,
        mainboard: active.mainboard,
      };
    if (recognized)
      return {
        source: 'recognized',
        deckId: recognized.deckId,
        name: recognized.name,
        format: recognized.format,
        badge: recognized.badge,
        mainboard: recognized.mainboard,
      };
    return null;
  };

  /** The client showed a (new) list: the background reconciles it with the saved decks. */
  const captureClientDeck = () => {
    const client = tracker.clientDeck;
    if (!client || !deps.captureDeck || spectating()) {
      if (!client) {
        captureKey = null;
        captured = null;
      }
      return;
    }
    const age = selected ? now() - selected.at : Number.POSITIVE_INFINITY;
    const externalId = selected && age >= 0 && age <= SELECTED_DECK_TTL_MS ? selected.id : undefined;
    const key = JSON.stringify([client.mainboard, client.sideboard, externalId ?? null]);
    if (key === captureKey) return;
    captureKey = key;
    const format = tracker.format ?? 'other';
    deps
      .captureDeck({
        format,
        mainboard: client.mainboard,
        sideboard: client.sideboard,
        ...(externalId ? { externalId } : {}),
      })
      .then((resolved) => {
        if (disabled || captureKey !== key || !resolved) return;
        captured = resolved;
        tracker.linkDeck({
          deckId: resolved.deckId,
          link: resolved.link,
          ...(resolved.revisionId ? { revisionId: resolved.revisionId } : {}),
        });
        ownDeck.set(deckState());
      })
      .catch(() =>
        deps.report('warn', 'decks.capture-failed', 'deck shown by the client could not be saved'),
      );
  };

  /** No list from the client nor the popup: look for the saved deck the cards seen so far match. */
  const recognizeFromPlay = () => {
    const current = tracker.game;
    if (!deps.recognizeDeck || recognizing || active || tracker.clientDeck || !current || spectating())
      return;
    const cards = current.ownCards;
    const copies = cards.reduce((n, e) => n + e.count, 0);
    if (copies < RECOGNITION_MIN || cards.length < recognizedAt + RECOGNITION_STEP) return;
    recognizedAt = cards.length;
    recognizing = true;
    deps
      .recognizeDeck({ format: current.format ?? 'other', cards })
      .then((resolved) => {
        if (disabled || active || tracker.clientDeck) return;
        if (resolved) recognized = resolved;
        library.set(tracker.libraryView(fallbackDeck()));
        ownDeck.set(deckState());
      })
      .catch(() => undefined) // no recognition: the overlay keeps listing the cards seen
      .finally(() => {
        recognizing = false;
      });
  };

  const publish = () => {
    const previousGame = game.store.current;
    const next = tracker.game;
    if (next?.phase === 'playing') confirmation.set(null); // a new match began: the question expired
    if (next && !previousGame) chosen = null; // a new match: the last one's choice does not carry over
    if (!next) {
      // Between matches: the next one brings its own deck.
      recognized = null;
      recognizedAt = 0;
    }
    game.set(next);
    captureClientDeck();
    recognizeFromPlay();
    library.set(tracker.libraryView(fallbackDeck()));
    ownDeck.set(deckState());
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
      .then((picked) => {
        if (request !== deckRequest || disabled) return;
        active = picked && picked.mainboard.length > 0 ? picked : null;
        library.set(tracker.libraryView(fallbackDeck()));
        ownDeck.set(deckState());
      });
  };

  const tracker = new EndstepMatchTracker(
    {
      now: deps.now ?? (() => new Date()),
      newId: deps.newId ?? (() => crypto.randomUUID()),
    },
    (event) => {
      // With the client's match id, another tab's copy collapses into one record in the background
      // (ADR-0063): a match ended before this tab acted is saved too.
      const knownId = event.type === 'match-completed' && Boolean(event.match.endstepMatchId);
      const playedHere = acted || !tapReportsActions || knownId;
      acted = false; // the next match must be played here too
      rivalry.set(null); // the next opponent is another
      dropDraft(); // saved below, or nothing to keep
      // Second lock: a spectated match never reaches storage, whatever the session emitted.
      if (event.type !== 'match-completed' || spectating()) return;
      if (!playedHere) {
        // Shown here, played elsewhere (another tab, another device): that one saves it (ADR-0060).
        chosen = null;
        deps.report(
          'info',
          'match.played-elsewhere',
          'match shown in this tab was played elsewhere: not saved',
        );
        return;
      }
      const match = chosen ? { ...event.match, opponentArchetypeId: chosen } : event.match;
      chosen = null;
      // The tracker forgets the match as it ends: its last snapshot still names the commanders.
      const last = game.store.current;
      const commanders = last?.matchId === match.id ? last.opponentCommanders : undefined;
      deps
        .saveMatch(match)
        .then(() =>
          confirmation.set({
            matchId: match.id,
            opponentCards: [...new Set(match.games.flatMap((g) => g.opponentCardsSeen))],
            ...(match.format !== 'other' ? { format: match.format } : {}),
            ...(commanders ? { commanders } : {}),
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

  /**
   * Each step of this match's sideboarding, logged once per game (local diagnostics, no card, no
   * deck): the prompt seen, the answer paired with it (or unpaired: no prompt open), the swaps
   * recorded. One real match then tells which step a client change broke (ADR-0047, ADR-0050).
   */
  let steps = new Set<string>();
  let stepsMatch: string | null = null;
  const step = (code: string, game?: number) => {
    const key = `${code}${game ?? ''}`;
    if (steps.has(key)) return;
    steps.add(key);
    deps.report('info', `sideboard.${code}`, game === undefined ? code : `game ${game}`);
  };

  const stopListening = listenToTap(deps.win, {
    onMessages(messages) {
      if (disabled) return;
      deps.detector.noteGameActivity();
      for (const message of messages) {
        if (message.kind === 'viewer-acted') {
          if (!spectating()) acted = true;
          continue;
        }
        if (message.kind === 'match-identity') participants = message.participants;
        else if (message.kind === 'match-setup' && message.ranked !== undefined) ranked = message.ranked;
        else if (message.kind === 'seat-names')
          for (const { seat, name } of message.names) seatNames.set(seat, name);
        const open = tracker.sideboardingOpen;
        const game = tracker.sideboardingFor ?? undefined;
        tracker.handle(message);
        if (message.kind === 'sideboarding') step('prompt', tracker.sideboardingFor ?? undefined);
        // An answer with no prompt open: a DECLINE of an in-game choice, or a prompt that was missed.
        else if (message.kind === 'sideboard-submitted')
          step(open ? 'answer' : message.kept ? 'unpaired-submit' : 'unpaired-decline', game);
      }
      const current = tracker.game;
      if (current?.matchId !== stepsMatch) {
        stepsMatch = current?.matchId ?? null;
        steps = new Set();
      }
      if (current?.swaps) step('recorded', current.swaps.game);
      publish();
      scheduleDraft();
      identifyOpponent();
      const learnt = tracker.takeLearntLands();
      if (learnt.length > 0) {
        lands.set(mergeLandTypes(lands.store.current, learnt));
        void deps.learnLands?.(learnt).catch(() => undefined);
      }
    },
    onRejected(kinds) {
      deps.report('warn', 'tap.rejected', kinds.join(','));
    },
    onTapReady() {
      tapReportsActions = true;
    },
    onLadders(ladders) {
      // The ladder of this match's format, once per match: the standing as it started (ADR-0063).
      const matchId = tracker.game?.matchId ?? null;
      const format = tracker.format;
      const ladder = ladders.find((l) => l.format === format);
      if (!matchId || rated === matchId || !ladder || disabled || spectating()) return;
      rated = matchId;
      tracker.addDeviceFacts({
        rating: {
          rating: ladder.rating,
          ...(ladder.rank === undefined ? {} : { rank: ladder.rank }),
          ...(ladder.provisional === undefined ? {} : { provisional: ladder.provisional }),
        },
      });
    },
    onDeckLibrary(decks) {
      // Independent of game tracking: the deck list is read on the client's deck pages too. Never
      // while spectating: a deck list seen then may be another player's.
      if (!deps.syncDeckLibrary || decks.length === 0 || spectating()) return;
      deps
        .syncDeckLibrary(decks)
        .catch(() => deps.report('warn', 'decks.sync-failed', 'saved decks could not be synced'));
    },
    onDeckSelected(id) {
      // Picked in the lobby, before the match: the next list the client shows is played with it.
      if (disabled || spectating()) return;
      selected = { id, at: now() };
    },
    onDeckIndex(decks) {
      if (!deps.indexDecks || decks.length === 0 || spectating()) return;
      deps
        .indexDecks(decks)
        .then((ids) => {
          if (ids.length === 0) return;
          const request = {
            source: BRIDGE_SOURCE,
            version: BRIDGE_VERSION,
            kind: READ_DECKS_KIND,
            ids: [...ids],
          };
          deps.win.postMessage(request, deps.win.location.origin);
        })
        .catch(() => deps.report('warn', 'decks.index-failed', 'saved deck list could not be read'));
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
      ownDeck.set(null);
      library.set({ status: 'unavailable', reason: 'waiting' });
    },
  });

  /*
   * Who plays (ADR-0063): the participants' usernames and each seat's in-game name, in memory only
   * and only until the opponent's keyed fingerprint is known; the names never reach the tracker, the
   * session, a draft or storage. The opponent = the participant whose name the opponent's seat shows
   * (an in-game name may add to the account's: "Name LPO"), else the one who is not the viewer; without
   * match details, the in-game name. A bot has no fingerprint.
   */
  let participants: ReadonlyArray<{ readonly name: string; readonly bot: boolean }> = [];
  /** This match is ranked (match details): the player's own standing is read at its start. */
  let ranked = false;
  let rated: string | null = null;
  const seatNames = new Map<string, string>();
  let identified: string | null = null;
  const same = (account: string, inGame: string) => {
    const [a, g] = [account.trim().toLowerCase(), inGame.trim().toLowerCase()];
    return g === a || g.startsWith(`${a} `);
  };
  const identifyOpponent = () => {
    const matchId = tracker.game?.matchId ?? null;
    const viewer = tracker.viewerSeat;
    if (!deps.opponentKey || !matchId || identified === matchId || viewer === null) return;
    const others = [...seatNames].filter(([s]) => s !== viewer);
    const mine = seatNames.get(viewer);
    if (others.length !== 1) return;
    const [, inGame] = others[0] as [string, string];
    const named = participants.find((p) => same(p.name, inGame));
    const rest = mine ? participants.filter((p) => !same(p.name, mine)) : [];
    const opponent = named ?? (rest.length === 1 ? rest[0] : undefined);
    identified = matchId;
    // The player's own standing as the ranked match starts: their own username, asked of the tap.
    const self = mine
      ? participants.find((p) => same(p.name, mine))
      : opponent && participants.length === 2
        ? participants.find((p) => p !== opponent)
        : undefined;
    if (ranked && self && !self.bot)
      deps.win.postMessage(
        { source: BRIDGE_SOURCE, version: BRIDGE_VERSION, kind: READ_RATING_KIND, username: self.name },
        deps.win.location.origin,
      );
    if (opponent?.bot) return;
    const name = opponent?.name ?? inGame;
    deps
      .opponentKey(name)
      .then(async (key) => {
        if (!key || disabled || tracker.game?.matchId !== matchId) return;
        tracker.addDeviceFacts({ opponentKey: key });
        const met = await deps.headToHead?.(key);
        if (met && !disabled && tracker.game?.matchId === matchId) rivalry.set(met);
      })
      .catch(() => undefined);
  };

  /*
   * The match in progress outlives this page (ADR-0060). Written (at most every DRAFT_EVERY_MS, only
   * when it changed) for a match played here; dropped when the match is saved or discarded. A page that
   * joins a match first waits for its first full state, then continues the draft if it is this match.
   */
  let draftTimer: ReturnType<typeof setTimeout> | null = null;
  let lastDraft = '';
  const dropDraft = () => {
    if (draftTimer !== null) clearTimeout(draftTimer);
    draftTimer = null;
    if (lastDraft === '') return;
    lastDraft = '';
    void deps.clearDraft?.().catch(() => undefined);
  };
  const writeDraft = () => {
    draftTimer = null;
    if (disabled || !deps.saveDraft) return;
    const snapshot = spectating() || !(acted || !tapReportsActions) ? null : tracker.snapshot();
    if (!snapshot) {
      if (spectating()) dropDraft();
      return;
    }
    const draft: MatchDraft = {
      session: {
        ...snapshot.session,
        pendingPlans: snapshot.session.pendingPlans.map(([n, plan]) => [n, plan]),
      },
      mains: snapshot.mains.map(([n, list]) => [n, [...list]]),
      ...(chosen ? { chosen } : {}),
    };
    const text = JSON.stringify(draft);
    if (text === lastDraft) return;
    lastDraft = text;
    deps.saveDraft(draft).catch(() => {
      lastDraft = ''; // try again at the next change
    });
  };
  const scheduleDraft = () => {
    if (deps.saveDraft && draftTimer === null && !disabled)
      draftTimer = setTimeout(writeDraft, DRAFT_EVERY_MS);
  };
  if (deps.takeDraft || deps.lateStart) tracker.awaitState(deps.lateStart === true);
  if (deps.takeDraft) {
    let answered = false;
    const answer = (handle: DraftHandle | null) => {
      if (answered || disabled) return;
      answered = true;
      tracker.offerDraft(handle ? { draft: handle.draft, ageMs: handle.ageMs } : null, (adopted) => {
        if (!handle) return;
        if (!adopted) {
          void deps.releaseDraft?.(handle.key).catch(() => undefined);
          return;
        }
        chosen = handle.draft.chosen ?? null;
        lastDraft = '';
        deps.report('info', 'match.resumed', `games=${handle.draft.session.match.games.length}`);
        // Only a match played here was ever drafted: this tab (reloaded, updated) plays it. A closed
        // tab's match counts here once claimed: other tabs open on it may try too, one wins.
        if (handle.own) acted = true;
        void deps
          .claimDraft?.(handle.key)
          .then((claimed) => {
            if (claimed && !disabled) acted = true;
          })
          .catch(() => undefined);
      });
      publish();
    };
    deps.takeDraft().then(answer, () => answer(null));
    setTimeout(() => answer(null), DRAFT_WAIT_MS);
  } else if (deps.lateStart) tracker.offerDraft(null);

  // Greets the tap: one already in the page answers that it reports the viewer's actions (ADR-0060).
  try {
    deps.win.postMessage(
      { source: BRIDGE_SOURCE, version: BRIDGE_VERSION, kind: TAP_HELLO_KIND },
      deps.win.location.origin,
    );
  } catch {
    // A closed or navigating window: nothing to greet.
  }

  return {
    game: game.store,
    deck: ownDeck.store,
    library: library.store,
    spectator: spectator.store,
    confirmation: confirmation.store,
    lands: lands.store,
    rivalry: rivalry.store,
    async confirm(opponentArchetypeId) {
      const pending = confirmation.store.current;
      confirmation.set(null);
      if (!pending || !deps.setArchetype) return false;
      return deps.setArchetype(pending.matchId, opponentArchetypeId).then(
        () => true,
        () => {
          deps.report('error', 'match.archetype-failed', 'opponent archetype could not be saved');
          return false;
        },
      );
    },
    dismiss() {
      confirmation.set(null);
    },
    choose(opponentArchetypeId) {
      chosen = opponentArchetypeId && opponentArchetypeId.length <= 80 ? opponentArchetypeId : null;
      scheduleDraft();
    },
    dispose() {
      // The draft stays: this page may be going away with the match still on (ADR-0060).
      if (draftTimer !== null) clearTimeout(draftTimer);
      draftTimer = null;
      unsubscribe();
      stopListening();
      stopWatchingDeck();
      game.clear();
      ownDeck.clear();
      library.clear();
      spectator.clear();
      confirmation.clear();
      lands.clear();
      rivalry.clear();
    },
  };
};
