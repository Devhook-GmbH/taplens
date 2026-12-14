import '../lib/zod-jitless';
import { createBackup, parseBackup, telemetryEventsFor } from '@taplens/shared';
import { CONTRACT_VERSION } from '@taplens/shared/endstep';
import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { type ChangeTracker, wireAccount } from '../lib/account/background-account';
import { BugReportClient } from '../lib/bug-report/bug-report-client';
import { TapLensDatabase } from '../lib/db/database';
import { DexieDeckRepository } from '../lib/db/deck-repository';
import { DexieGuideRepository } from '../lib/db/guide-repository';
import { DexieMatchRepository } from '../lib/db/match-repository';
import { importDeck, withActiveDeck } from '../lib/decks/deck-service';
import { buildGuide } from '../lib/decks/guide-service';
import { buildSnapshot, DiagnosticLogger } from '../lib/diagnostics/logger';
import { ACCOUNT_SYNC, env } from '../lib/env';
import { StorageFullError } from '../lib/errors';
import { onMessage } from '../lib/messaging';
import { isFirefox } from '../lib/platform';
import { activeDeckId, overlayCollapsed, telemetryOptIn } from '../lib/settings';
import { computeStatsSummary } from '../lib/stats-service';
import {
  hasAccountDataConsent,
  hasTechnicalDataConsent,
  type PermissionsApi,
} from '../lib/telemetry/firefox-consent';
import { TelemetryClient } from '../lib/telemetry/telemetry-client';

/** Composition root: wires adapters (Dexie, storage, network) to message handlers. */
export default defineBackground({
  type: 'module',
  main() {
    const db = new TapLensDatabase();
    const logger = new DiagnosticLogger(db);
    const matches = new DexieMatchRepository(db, (id, issues) => {
      void logger.log(
        'warn',
        'storage.corrupt-row',
        `match row skipped (id=${String(id)}, issues=${issues})`,
      );
    });
    const telemetry = new TelemetryClient({
      endpoint: `${env.WXT_API_BASE_URL}/telemetry-ingest`,
      // Explicit opt-in everywhere; on Firefox also the browser's optional data-collection permission.
      hasConsent: async () =>
        (await telemetryOptIn.getValue()) === true &&
        (!isFirefox || (await hasTechnicalDataConsent(browser.permissions as unknown as PermissionsApi))),
    });
    const bugReports = new BugReportClient({ endpoint: `${env.WXT_API_BASE_URL}/bug-report-ingest` });

    const decks = new DexieDeckRepository(db, (id, issues) => {
      void logger.log('warn', 'storage.corrupt-row', `deck row skipped (id=${String(id)}, issues=${issues})`);
    });

    onMessage('match:save', async ({ data }) => {
      try {
        const deckId = await activeDeckId.getValue().catch(() => '');
        const deck = deckId ? await decks.get(deckId) : undefined;
        await matches.save(withActiveDeck(data, deck));
        changed('matches', [data.id]);
      } catch (error) {
        if (error instanceof StorageFullError) {
          await logger.log('error', 'storage.quota-exceeded', 'match not saved: storage quota exceeded');
        }
        throw error;
      }
    });
    onMessage('stats:summary', () => computeStatsSummary(matches));
    onMessage('deck:list', () => decks.list());
    onMessage('deck:import', async ({ data }) => {
      const result = importDeck(data, { now: () => new Date(), newId: () => crypto.randomUUID() });
      if (result.ok) {
        await decks.save(result.deck);
        changed('decks', [result.deck.id]);
      }
      return result;
    });
    const guides = new DexieGuideRepository(db, (id, issues) => {
      void logger.log(
        'warn',
        'storage.corrupt-row',
        `guide row skipped (id=${String(id)}, issues=${issues})`,
      );
    });
    // Optional account + cloud sync (ADR-0017), off unless the build flag is on.
    const changed: ChangeTracker = ACCOUNT_SYNC
      ? wireAccount({
          supabaseUrl: env.WXT_SUPABASE_URL,
          publishableKey: env.WXT_SUPABASE_PUBLISHABLE_KEY,
          matches,
          decks,
          guides,
          hasConsent: async () =>
            !isFirefox || hasAccountDataConsent(browser.permissions as unknown as PermissionsApi),
        })
      : () => undefined;

    onMessage('guides:list', ({ data }) => guides.listForDeck(data));
    onMessage('guide:save', async ({ data }) => {
      const result = buildGuide(data, await decks.get(data.deckId), {
        now: () => new Date(),
        newId: () => crypto.randomUUID(),
      });
      if (!result.ok) return result;
      const saved = await guides.save(result.guide);
      changed('guides', [saved.id]);
      return { ...result, guide: saved };
    });
    onMessage('guide:delete', async ({ data }) => {
      await guides.remove(data);
      changed('guides', [data]);
    });
    onMessage('deck:active-main', async () => {
      const deckId = await activeDeckId.getValue().catch(() => '');
      const deck = deckId ? await decks.get(deckId) : undefined;
      return deck ? deck.mainboard.map(({ name, count }) => ({ name, count })) : null;
    });
    onMessage('guide:active', async ({ data }) => {
      const deckId = await activeDeckId.getValue().catch(() => '');
      return deckId ? ((await guides.find(deckId, data)) ?? null) : null;
    });
    onMessage('matches:list', () => matches.list());
    onMessage('match:set-archetype', async ({ data }) => {
      const match = await matches.get(data.id);
      if (!match) return;
      const confirmed = { ...match, opponentArchetypeId: data.opponentArchetypeId };
      await matches.save(confirmed); // MatchSchema validates the id before anything is stored
      changed('matches', [confirmed.id]);
      const deck = confirmed.deckId ? await decks.get(confirmed.deckId) : undefined;
      const guide = deck ? await guides.find(deck.id, data.opponentArchetypeId) : undefined;
      const events = telemetryEventsFor(confirmed, deck, guide);
      // TelemetryClient checks the opt-in (and Firefox permission) first and fails closed.
      if (events.length > 0) {
        const result = await telemetry.send(events);
        if (result.status === 'failed')
          await logger.log('warn', 'telemetry.send-failed', `telemetry ${result.reason}`);
      }
    });
    onMessage('match:delete', async ({ data }) => {
      await matches.remove(data);
      changed('matches', [data]);
    });
    onMessage('backup:export', async () =>
      createBackup(await matches.list(), await decks.list(), new Date()),
    );
    onMessage('backup:import', async ({ data }) => {
      const parsed = parseBackup(data);
      if (!parsed.ok) return parsed;
      try {
        // Same id ⇒ the imported row replaces the local one (idempotent re-import).
        for (const match of parsed.matches) await matches.save(match);
        for (const deck of parsed.decks) await decks.save(deck);
        changed(
          'matches',
          parsed.matches.map((m) => m.id),
        );
        changed(
          'decks',
          parsed.decks.map((d) => d.id),
        );
      } catch {
        return { ok: false, reason: 'storage' } as const;
      }
      return {
        ok: true,
        matches: parsed.matches.length,
        decks: parsed.decks.length,
        skipped: parsed.skipped,
      } as const;
    });
    onMessage('deck:delete', async ({ data }) => {
      const deckGuides = await guides.listForDeck(data);
      await decks.remove(data);
      await guides.removeForDeck(data);
      changed('decks', [data]);
      changed(
        'guides',
        deckGuides.map((g) => g.id),
      );
      if ((await activeDeckId.getValue().catch(() => '')) === data) await activeDeckId.setValue('');
    });
    onMessage('diagnostics:log', async ({ data }) => {
      await logger.log(data.level, data.code, data.message);
    });
    onMessage('diagnostics:snapshot', async ({ data }) =>
      buildSnapshot({
        extensionVersion: browser.runtime.getManifest().version,
        userAgent: data.userAgent,
        isBrave: data.isBrave,
        contractVersion: CONTRACT_VERSION,
        overlayCollapsed: await overlayCollapsed.getValue().catch(() => false),
        matchesStored: await matches.count().catch(() => 0),
        events: await logger.recent(),
      }),
    );
    onMessage('telemetry:send', async ({ data }) => {
      const result = await telemetry.send(data);
      if (result.status === 'failed') {
        await logger.log(
          'warn',
          'telemetry.send-failed',
          `reason=${result.reason} http=${result.httpStatus ?? '-'}`,
        );
      }
      return result;
    });

    onMessage('bug-report:send', async ({ data }) => {
      const result = await bugReports.send(data);
      if (result.status !== 'sent') {
        const detail =
          result.status === 'failed' ? `${result.reason} http=${result.httpStatus ?? '-'}` : result.reason;
        await logger.log('warn', 'bug-report.send-failed', `reason=${detail}`);
      }
      return result;
    });

    browser.runtime.onInstalled.addListener(({ reason }) => {
      void logger.log('info', 'lifecycle.installed', `reason=${reason}`);
    });
  },
});
