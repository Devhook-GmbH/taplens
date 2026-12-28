import type {
  Backup,
  BugReportSubmission,
  CardEntry,
  CustomArchetype,
  Deck,
  DeckMatchups,
  DeckTextAnalysis,
  DiagnosticSnapshot,
  Format,
  Match,
  MetagameCatalogue,
} from '@taplens/shared';
import { defineExtensionMessaging } from '@webext-core/messaging';
import type {
  AccountStatus,
  DeleteResult,
  RequestCodeResult,
  SyncResult,
  VerifyResult,
} from './account/account-service';
import type { BugReportResult } from './bug-report/bug-report-client';
import type { SideboardSuggestion } from './decks/client-deck-service';
import type { DeckImportInput, DeckImportResult } from './decks/deck-service';
import type { GuideImportInput, GuideImportResult, GuideInput, GuideSaveResult } from './decks/guide-service';
import type { ImportStatus } from './history/history-import';
import type { RivalryView } from './overlay/view-model';
import type { TelemetryResult } from './telemetry/telemetry-client';
import type { ActiveDeck, DraftHandle, ResolvedDeck } from './tracking/endstep-tracking';

export interface StatsSummary {
  readonly matches: number;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly winRate: number | null;
  readonly playWinRate: number | null;
  readonly drawWinRate: number | null;
  readonly byDeck: ReadonlyArray<{ deckId: string; winRate: number | null; played: number }>;
}

export type BackupImportResult =
  | {
      readonly ok: true;
      readonly matches: number;
      readonly decks: number;
      readonly guides: number;
      readonly skipped: number;
    }
  | { readonly ok: false; readonly reason: 'not-json' | 'not-a-backup' | 'storage' };

/** Outcome of a saved-decks sync (counts only). */
export type DeckLibrarySyncResult =
  | { ok: true; created: number; revised: number; updated: number; unchanged: number }
  | { ok: false; reason: 'invalid' | 'storage' };

/** Typed RPC between content script / popup and the background service worker. */
interface ProtocolMap {
  /** The background's build id (ADR-0037): pages check they talk to the same build. */
  'runtime:build'(): string;
  'match:save'(match: Match): void;
  /** The match in progress of the sending tab (ADR-0060): kept, cleared, taken back, claimed, released. */
  'match:draft-save'(draft: unknown): void;
  'match:draft-clear'(): void;
  'match:draft-take'(): DraftHandle | null;
  'match:draft-claim'(key: string): boolean;
  'match:draft-release'(key: string): void;
  /** Import of the player's past matches from the client's history (ADR-0063). */
  'history:start'(): void;
  'history:stop'(): void;
  'history:status'(): ImportStatus | null;
  'history:page'(page: { rows: unknown; next: unknown }): boolean;
  /** The record against an opponent, by fingerprint (ADR-0063); null when never met. */
  'match:head-to-head'(opponentKey: string): RivalryView | null;
  /** The keyed fingerprint of an opponent's username (ADR-0063); null for no usable name or a bot. */
  'opponent:key'(name: string): string | null;
  /** Which of the player's own cards are lands, learnt in play (ADR-0062): read, and add to. */
  'cards:land-types'(): Record<string, boolean>;
  'cards:learn-lands'(learnt: unknown): void;
  /** The overlay's header logo: opens the dashboard in a new tab, next to the game. */
  'dashboard:open'(): void;
  'deck:list'(): Deck[];
  'deck:import'(input: DeckImportInput): DeckImportResult;
  /** Smart import: title, section sizes and likely format of a pasted list, before saving. */
  'deck:analyze'(text: string): DeckTextAnalysis;
  'deck:delete'(id: string): void;
  /** Deck management by the player (ADR-0062): file under a format, merge two, assign matches. */
  'deck:set-format'(input: { id: string; format: Format }): void;
  'deck:merge'(input: { from: string; into: string }): void;
  'matches:assign-deck'(input: { ids: string[]; deckId: string }): number;
  /** One deck's plans per matchup in its format: saved guides and latest recorded swaps (ADR-0036). */
  'sideboard:matchups'(deckId: string): DeckMatchups;
  'guide:save'(input: GuideInput): GuideSaveResult;
  'guide:delete'(id: string): void;
  /** Guides for one deck from an AI-assisted import (ADR-0066): re-checked, saved all or none. */
  'guide:import'(input: GuideImportInput): GuideImportResult;
  /** The deck picked in the popup, with its current list (overlay: left column, exact odds); null without one. */
  'deck:active'(): ActiveDeck | null;
  /**
   * The main deck the game client showed (registered for the match, or read when sideboarding),
   * reconciled with the saved decks and saved when it changed (ADR-0025); re-validated here.
   */
  'deck:capture-match'(input: unknown): ResolvedDeck | null;
  /** The saved deck the player's own cards seen so far match; nothing saved. Re-validated here. */
  'deck:match-live'(input: unknown): ResolvedDeck | null;
  /** Between games: the player's guide and their learnt swaps for (deck, opponent archetype). */
  'sideboard:suggest'(input: { deckId: string | null; opponentArchetypeId: string }): SideboardSuggestion;
  /** The player just confirmed their sideboarding (match in progress): remembered at once. Re-validated. */
  'sideboard:observed'(input: unknown): void;
  'matches:list'(): Match[];
  'match:delete'(id: string): void;
  /** The player confirmed the opponent archetype after a match (feeds charts and opt-in telemetry). */
  'match:set-archetype'(input: { id: string; opponentArchetypeId: string }): void;
  /** The player corrected the format of a match (ADR-0019). */
  'match:set-format'(input: { id: string; format: Format }): void;
  /** The player corrected the deck of a match ('' = no deck); clears the recognised revision. */
  'match:set-deck'(input: { id: string; deckId: string }): void;
  /** The player's short note on a match; empty text removes it. */
  'match:set-note'(input: { id: string; note: string }): void;
  'deck:rename'(input: { id: string; name: string }): void;
  /** The viewer's own saved decks read from the game client (ADR-0022); re-validated here. */
  'deck:sync-library'(decks: unknown[]): DeckLibrarySyncResult;
  /** The viewer's deck list (no cards, ADR-0026); answers the ids to read in full. Re-validated here. */
  'deck:index'(decks: unknown[]): string[];
  /** The player entered the copies a revision took out (play only shows what came in). */
  'deck:revision-set-removed'(input: { deckId: string; revisionId: string; removed: CardEntry[] }): void;
  /** The metagame catalogue in use (bundled seed or newer published copy). No network call. */
  'metagame:catalogue'(): MetagameCatalogue;
  /** The player's own deck names for unlisted opponents (ADR-0045). Device only. */
  'archetypes:custom'(): CustomArchetype[];
  /**
   * Names the opponent's deck (re-validated here): the catalogue archetype or custom name it already
   * is, else a new custom one of that format — the saved match's, when `matchId` names one whose
   * format is known (it may be inferred only as the match is saved); null = not a usable name, or the
   * list is full.
   */
  'archetypes:add-custom'(input: { name: string; format: string; matchId?: string }): {
    id: string;
    name: string;
    format: Format;
  } | null;
  /** Renames one of them (ADR-0055); never into a name another archetype of its format has. */
  'archetypes:rename-custom'(input: { id: string; name: string }): {
    ok: boolean;
    reason?: 'empty' | 'missing' | 'taken';
  };
  /** Deletes one of them (ADR-0055): its matches move to "Other", its guides are deleted. */
  'archetypes:delete-custom'(id: string): void;
  'backup:export'(): Backup;
  'backup:import'(text: string): BackupImportResult;
  'stats:summary'(): StatsSummary;
  'diagnostics:log'(event: { level: 'info' | 'warn' | 'error'; code: string; message: string }): void;
  'diagnostics:snapshot'(input: { userAgent: string; isBrave: boolean }): DiagnosticSnapshot;
  'telemetry:send'(events: unknown[]): TelemetryResult;
  'bug-report:send'(report: BugReportSubmission): BugReportResult;
  /** Optional account (ADR-0017): registered only when WXT_ACCOUNT_SYNC is on. */
  'account:status'(): AccountStatus;
  'account:request-code'(email: string): RequestCodeResult;
  'account:verify'(input: { email: string; code: string }): VerifyResult;
  'account:sync'(): SyncResult;
  'account:sign-out'(): void;
  'account:delete'(): DeleteResult;
}

export const { sendMessage, onMessage } = defineExtensionMessaging<ProtocolMap>();
