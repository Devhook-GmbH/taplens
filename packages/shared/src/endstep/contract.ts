/**
 * Integration contract with the third-party web client hosted at endstep.cc.
 *
 * This is NOT environment configuration: it is a versioned description of a public third-party
 * site, shared by the extension (runtime) and the SRE canary (tests/canary). When the canary
 * fails, update this file and bump CONTRACT_VERSION (see .claude/skills/endstep-contract).
 *
 * Trademark note: "Endstep" may appear only in compatibility statements, never in product naming.
 */
export const CONTRACT_VERSION = '2026.12.08';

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
 * In-game DOM selectors. `null` = not yet mapped against an authenticated game session:
 * the detector stays idle and logs `detector.contract-unmapped` instead of guessing.
 *
 * PUBLIC INFORMATION ONLY. endstep.cc's terms forbid tools that "see hidden information or gain an
 * unfair advantage": a selector may target only what both players can see on screen (battlefield,
 * graveyards, exile, revealed cards, the visible game log, turn and result indicators). Never map
 * the opponent's hand, library or any hidden zone, even if the DOM happens to expose it.
 */
export interface GameSelectors {
  readonly board: string | null;
  readonly opponentName: string | null;
  readonly opponentCardZones: string | null;
  readonly gameLog: string | null;
  readonly turnIndicator: string | null;
}

export const GAME_SELECTORS: GameSelectors = {
  board: null,
  opponentName: null,
  opponentCardZones: null,
  gameLog: null,
  turnIndicator: null,
};

export const isGameContractMapped = (selectors: GameSelectors = GAME_SELECTORS): boolean =>
  Object.values(selectors).every((value) => typeof value === 'string' && value.length > 0);
