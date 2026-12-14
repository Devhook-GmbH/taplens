import type {
  Backup,
  BugReportSubmission,
  Deck,
  DiagnosticSnapshot,
  Match,
  SideboardGuide,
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
import type { DeckImportInput, DeckImportResult } from './decks/deck-service';
import type { GuideInput, GuideSaveResult } from './decks/guide-service';
import type { TelemetryResult } from './telemetry/telemetry-client';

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
  | { readonly ok: true; readonly matches: number; readonly decks: number; readonly skipped: number }
  | { readonly ok: false; readonly reason: 'not-json' | 'not-a-backup' | 'storage' };

/** Typed RPC between content script / popup and the background service worker. */
interface ProtocolMap {
  'match:save'(match: Match): void;
  'deck:list'(): Deck[];
  'deck:import'(input: DeckImportInput): DeckImportResult;
  'deck:delete'(id: string): void;
  'guides:list'(deckId: string): SideboardGuide[];
  'guide:save'(input: GuideInput): GuideSaveResult;
  'guide:delete'(id: string): void;
  /** Main deck of the active deck (overlay: exact draw odds, ADR-0016); null without one. */
  'deck:active-main'(): Array<{ name: string; count: number }> | null;
  /** The guide of the active deck against an archetype (overlay, between games). */
  'guide:active'(opponentArchetypeId: string): SideboardGuide | null;
  'matches:list'(): Match[];
  'match:delete'(id: string): void;
  /** The player confirmed the opponent archetype after a match (feeds charts and opt-in telemetry). */
  'match:set-archetype'(input: { id: string; opponentArchetypeId: string }): void;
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
