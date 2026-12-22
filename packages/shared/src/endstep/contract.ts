/**
 * Integration contract with the third-party web client hosted at endstep.cc.
 *
 * This is NOT environment configuration: it is a versioned description of a public third-party
 * site, shared by the extension (runtime) and the SRE canary (tests/canary). When the canary
 * fails, update this file and bump CONTRACT_VERSION (see .claude/skills/endstep-contract).
 *
 * Trademark note: "Endstep" may appear only in compatibility statements, never in product naming.
 */
export const CONTRACT_VERSION = '2026.12.22.5';

export const ENDSTEP_ORIGIN = 'https://endstep.cc';

/** Manifest V3 match patterns for content scripts and host permissions. */
export const ENDSTEP_MATCH_PATTERNS = ['https://endstep.cc/*'] as const;

/** Public, unauthenticated structure verified daily by the canary. */
export const PUBLIC_CONTRACT = {
  /** SPA mount node. */
  appRoot: '#root',
  /** Vite-built ES module entry. */
  moduleEntry: 'script[type="module"][src^="/assets/"]',
  /** The app must render something into the root within this budget. */
  bootTimeoutMs: 15_000,
} as const;

/**
 * In-game DOM hooks (semantic attributes only, mapped on 2026-12-13 against a practice match;
 * fixture: apps/extension/src/lib/detection/fixtures/endstep-game.html). The DOM is used only to
 * know that a game screen is mounted and which seat is the viewer's (ADR-0015); everything about
 * the game itself comes from the protocol events below. `null` = not mapped: detector stays passive.
 *
 * PUBLIC INFORMATION ONLY. endstep.cc's terms forbid tools that "see hidden information or gain an
 * unfair advantage": a hook may target only what both players can see on screen (battlefield,
 * graveyards, exile, revealed cards, the visible game log, turn and result indicators). Never map
 * the opponent's hand, library or any hidden zone, even if the DOM happens to expose it.
 */
export interface GameSelectors {
  /** The mounted game screen; the only subtree the detector ever observes. */
  readonly gameRoot: string | null;
  /** The viewer's own board, carrying the seat index in `data-board-seat`. */
  readonly ownBoard: string | null;
  /**
   * Matched against the game root itself: the viewer is watching someone else's game (spectator
   * mode). The client renders `data-spectate="false"` on its game root while playing (2026-12-13
   * fixture); a spectated game is then never recorded, whatever seat the own board shows.
   */
  readonly spectatorRoot: string | null;
}

export const GAME_SELECTORS: GameSelectors = {
  gameRoot: '[data-testid="game-root"]',
  ownBoard: '[data-board-view="own"][data-board-seat]',
  spectatorRoot: '[data-spectate="true"]',
};

/** Attributes the detector watches on the game screen (seat and spectator changes, nothing else). */
export const GAME_ATTRIBUTES = ['data-board-seat', 'data-board-view', 'data-spectate'] as const;

/**
 * The client's match route (`/game/{matchId}`, bundle read 2026-12-20). Between two games of a match
 * the client swaps the game root for a "Sideboarding for game N…" screen (no hook of its own) whenever
 * the finished game's state carries no sideboarding prompt for the viewer: on this route a game root
 * that goes away means "between games", never "left the match" (ADR-0059).
 */
export const GAME_ROUTE = /^\/game\/[^/]+\/?$/;

export const isGameContractMapped = (selectors: GameSelectors = GAME_SELECTORS): boolean =>
  Object.values(selectors).every((value) => typeof value === 'string' && value.length > 0);

/**
 * The game stream (ADR-0015, ADR-0016). Only sockets whose path matches `gameSocketPath` are read, only
 * incoming frames, only these message types, and only when `protocolVersion` is supported: any other
 * version silently disables tracking. Authentication/profile sockets are never touched.
 * Besides public facts, only the viewer's OWN cards are read (their hand is already on their screen):
 * the opponent's hand and every library stay hidden placeholders and are never projected.
 */
export const PROTOCOL_CONTRACT = {
  gameSocketPath: /^\/play\/[\w-]+\/ws$/,
  /**
   * The client's main socket (lobby, chat, actions). Never listened to: only its OUTGOING frames are
   * tested for the sideboarding answer (`outgoing`), which the client never sends on the game socket
   * (bundle read 2026-12-18: `SIDEBOARD_SUBMIT`, `SIDEBOARD_WITHDRAW` and concessions always go to
   * the main socket, ADR-0053).
   */
  actionSocketPath: /^\/ws$/,
  hosts: /^(?:[\w-]+\.)?endstep\.cc$/,
  supportedVersion: 1,
  messageTypes: ['GAME_EVENT', 'GAME_STATE', 'GAME_OVER'],
  /**
   * The match is over (ADR-0061): `overType` is the match's last full state (our 2026-12-13 Bo3
   * capture: one, after game 2, `isMatchOver: true`); `goneType` = the server no longer has the game
   * (aborted, expired). Only their type is read for this, and `goneType` needs no protocol version.
   * `goneType` is mapped from an open-source tracker of the same client, not in our captures yet.
   */
  overType: 'GAME_OVER',
  goneType: 'GAME_GONE',
  /**
   * A reconnected socket's replay bundle (`{ type: 'ATTACH', payload: { frames: [...] } }`), and the
   * events' position in their game (`sequenceNumber`, restarting with each game; hash-like values
   * above 1e12 on reveals are no position). Not in our captures (shapes read from an open-source
   * tracker of the same client, ADR-0031): the canary and a live reconnect must confirm them.
   */
  attachType: 'ATTACH',
  /**
   * A player's command zone in a full state: only objects flagged `isCommander` are cards (the zone
   * also holds the client's own effect objects). Deduced like `attachType` (ADR-0031).
   */
  commandZoneKey: 'commandZone',
  /** Zones both players can see; a card moving anywhere else is never reported by name. */
  publicZones: ['Battlefield', 'Stack', 'Graveyard', 'Exile'],
  /** A card entering this zone makes the library order non-random (draw odds pause, ADR-0016). */
  libraryZone: 'Library',
  /** Placeholder the server sends for cards the viewer must not see. */
  hiddenCardName: 'Hidden card',
  /**
   * Keys of a full state (payload, then payload.matchScore) that may carry the match format
   * (ADR-0019). Not present in the 2026-12-13 captures (bot practice match): kept as an allow-list
   * so a label is used when the client sends one, and only ever as one of our format names
   * (normalizeFormatName). Without it, the format is inferred from deck size and card legality.
   */
  formatKeys: ['formatId', 'format', 'gameFormat', 'formatName'],
  /**
   * A match-level status frame (`{ type: 'MATCH_STATUS', payload: { matchId, status, format } }`),
   * sent without `protocolVersion`: only `formatKeys` are ever read from it. Its `format` is often the
   * game kind ("constructed"), which normalizeFormatName rejects; `formatId` ("Pauper") is the format.
   */
  statusType: 'MATCH_STATUS',
  /**
   * The viewer's own sideboarding prompt between two games of a match (ADR-0025), as the
   * `pendingAction` of a full state or of a delta: `CHOOSE_CARDS` with `contextType: 'sideboard'`;
   * `cardOptions` lists the viewer's main deck of the game just played (`sideboardState.mainCount`
   * cards, else `min`) then their sideboard. The commander swap mode is not sideboarding. Only card
   * names are read; a prompt the viewer already submitted is ignored (its order is not reliable).
   */
  sideboardPrompt: {
    type: 'CHOOSE_CARDS',
    contextType: 'sideboard',
    excludedMode: 'COMMANDER_SWAP',
    submittedState: 'SUBMITTED',
    deltaType: 'GAME_DELTA',
  },
  /**
   * The viewer's OWN answer to the sideboarding prompt (ADR-0025): the only outgoing frames ever
   * looked at, on the game and main sockets (ADR-0053). `SIDEBOARD_SUBMIT.orderedCards` = positions of the prompt's
   * options kept in the main deck; `DECLINE` = the main deck stays as it was. Only those positions
   * are read; the frame is sent untouched, before anything is read.
   */
  outgoing: { frameType: 'GAME_ACTION', submit: 'SIDEBOARD_SUBMIT', decline: 'DECLINE' },
  /**
   * Spectator mode (the viewer is not one of the players), when the frame has no `viewerSeatKey`
   * (below, read first). Not present in the 2026-12-13 captures (played matches): kept as an
   * allow-list so an explicit flag wins when the client sends one —
   * a boolean `true` under one of `spectatorFlagKeys`, or a role under `viewerRoleKeys` equal to
   * one of `spectatorRoles` (case-insensitive). Without them, a full state in which EVERY player's
   * hand is sent only as hidden placeholders means no seat is the viewer's: spectator as well.
   * The same flag or role is also read one level down, in a room/table object
   * (`spectatorScopeKeys`) or in the viewer's own entry (`viewerKeys`). A missing or null seat is
   * never evidence on its own (deduced shapes, not yet captured: ADR-0024).
   */
  spectatorFlagKeys: ['isSpectator', 'spectator', 'spectating', 'isSpectating'],
  /**
   * The viewer's seat, on the full state frame itself (beside `type` and `payload`, ADR-0061): a seat
   * number = the viewer plays it (no spectator heuristic then); a negative number = no seat, the viewer
   * is spectating. Read first; the keys above and the hidden hands apply only when it is absent. Mapped
   * from an open-source tracker of the same client (2026-12), not in our own captures yet (their
   * frames were anonymised): a live session must confirm it.
   */
  viewerSeatKey: 'viewerSeat',
  /** Each player's in-game name in a full state (ADR-0063): to tell the opponent among the participants. */
  playerNameKey: 'name',
  viewerRoleKeys: ['viewerRole', 'role'],
  spectatorRoles: ['spectator', 'spectating', 'observer'],
  spectatorScopeKeys: ['room', 'match', 'game', 'table'],
  viewerKeys: ['viewer', 'you', 'self', 'me'],
} as const;

/**
 * The client's own REST API, read-only, same origin only (ADR-0025, ADR-0022). Only GET responses of
 * these paths are read, after the page asked for them (no request of our own), and each goes through
 * a strict allow-list projection in the page before the bridge:
 *  - match details: `formatKeys` (the format), `ownDeckKey` (the viewer's own registered main deck,
 *    one card name per copy) and, of `participantsKey`, only the boolean `botFlagKey` of each entry
 *    (a practice match against a bot, ADR-0060), `gamesPerMatchKey` (ADR-0061) and the boolean
 *    `rankedKey` (ADR-0062); since ADR-0063 also the match id and the participants' usernames, device
 *    only (the opponent's kept as a keyed fingerprint). Never ratings here, nor the server's state
 *    fingerprint (it covers the opponent's hidden hand);
 *  - one saved deck of the viewer: id, title, format, folder, card names and copies
 *    (deck-library-projection.ts).
 * Request headers are never read. Of a request body, only one thing, in the page (ADR-0030): the
 * `selectedDeckKey` id of the viewer's own deck when they take a seat, queue or quick-play (a
 * same-origin JSON body of at most `selectionMaxBody` characters, never on the deck and folder
 * management routes); the body is not otherwise read or kept. Shapes mapped from an open-source
 * tracker of the same client (2026-12), not from our own capture yet: the canary and a live session
 * must confirm them.
 */
export const API_CONTRACT = {
  matchDetailsPath: /^\/api\/matches\/[0-9a-f-]{36}$/,
  deckPath: /^\/api\/decks\/[0-9a-f-]{36}$/,
  /**
   * The viewer's deck list (`[{ id, name, format, formatId, cardCount, folderId }]`, no cards) and
   * folders (`[{ id, name, parentId }]`), read from the client's own GET responses (ADR-0026): they
   * say which saved decks exist, so only new or changed ones are read in full.
   */
  deckListPath: /^\/api\/decks$/,
  foldersPath: /^\/api\/folders$/,
  /** Full list of one saved deck, read by the tap itself: GET, same origin, cookies only (ADR-0026). */
  deckUrl: (id: string) => `/api/decks/${id}`,
  deckId: /^[0-9a-f-]{36}$/,
  /** The deck the viewer plays with, in their seat / queue / quick-play request (ADR-0030). */
  selectedDeckKey: 'deckId',
  selectionMaxBody: 4096,
  /** Deck and folder management: a deck id in their bodies is not a deck selected to play. */
  deckManagementPath: /^\/api\/(?:decks|folders)(?:\/|$)/,
  formatKeys: ['formatId', 'format'],
  ownDeckKey: 'myDeck',
  participantsKey: 'participants',
  botFlagKey: 'isBot',
  /** Games per match (1, 3, 5…): ends a Bo1 whose stream says no score (ADR-0061). */
  gamesPerMatchKey: 'gamesPerMatch',
  /** Ranked or casual, as a boolean only (ADR-0062): never the ratings that come with it. */
  rankedKey: 'ranked',
  /**
   * The match's own id and each participant's username (ADR-0063): device only. Usernames go to the
   * isolated script and the background, which keeps only a keyed fingerprint of the opponent's.
   */
  matchIdKey: 'id',
  usernameKey: 'username',
  /**
   * The player's match history (ADR-0063), read only while an import the player started runs: the
   * client's own GET of `historyPath` (cursor-paged: `nextCursor`, the next page with `before`),
   * shown at `historyPage`. Each row: id (not the match's), createdAt, endedAt, result
   * (won/lost/draw), formatId, stakes ('ranked'), score { you, opponent }, deckId, opponent.username.
   * Mapped from an open-source tracker of the same client: a live import must confirm it.
   */
  historyPath: /^\/api\/me\/matches$/,
  /**
   * The player's OWN ladder standing (ADR-0063): read by the tap itself at the start of a ranked match,
   * GET, same origin, cookies only, for the player's own username. Of the answer only each ladder's
   * format, score (else rating), rank and provisional flag. Mapped from an open-source tracker of the
   * same client: a live ranked match must confirm it.
   */
  rankedPlayersUrl: (username: string) => `/api/ranked/players?username=${encodeURIComponent(username)}`,
  historyCursorParam: 'before',
  historyPage: '/history',
  /** The client's bots ("Forge AI", "Bot (…)"): never an opponent to fingerprint (ADR-0063). */
  botName: /^(?:forge ai|bot \(.+\))$/i,
} as const;

/**
 * The client's PUBLIC metagame API (ADR-0026), unauthenticated, read by the background without
 * cookies: per format, the archetypes by share (`decks.items[]`: name, slug, share.rate, players)
 * and each archetype's cards by play rate (`cards.items[]`: name, playRate.rate). Verified live on
 * 2026-12-15: 300 requests per minute per client (`x-ratelimit-remaining`, `x-ratelimit-reset`,
 * `retry-after` on 429/503), no ETag; each format carries a `derivationVersion` that changes when
 * its data is rebuilt, used as the change marker. The window is the last 30 days
 * (`provenance.window.preset`); archetype lists are paged (`page`, `pageSize` ≤ 50, `total`;
 * verified 2026-12-17: 477 Duel Commander decks, 212 Pauper).
 * Two populations (`population=rated|casual`, any other value is a 400; verified 2026-12-18): the
 * default is `rated`, which a format without rated play (`hasRatedPlay: false`: Standard, Pioneer)
 * leaves empty. Rated + casual = the format's `registrations`; a deck keeps its slug in both, and each
 * page says its own population (`provenance.population`) and total (`totals.registrations`).
 */
export type MetagamePopulation = 'rated' | 'casual';
export const METAGAME_API = {
  formats: `${ENDSTEP_ORIGIN}/api/metagame/v1/formats`,
  pageSize: 50,
  archetypes: (formatId: string, page: number, population: MetagamePopulation) =>
    `${ENDSTEP_ORIGIN}/api/metagame/v1/${encodeURIComponent(formatId)}/decks?pageSize=50&page=${page}&population=${population}`,
  cards: (formatId: string, slug: string, population: MetagamePopulation) =>
    `${ENDSTEP_ORIGIN}/api/metagame/v1/${encodeURIComponent(formatId)}/decks/${encodeURIComponent(slug)}/cards?pageSize=50&population=${population}`,
  /** Requests per window always left to the client itself (the player may be on the site). */
  reserve: 150,
} as const;
