import '../lib/zod-jitless';
import {
  addCustomArchetype,
  analyzeDecklist,
  archetypeFormat,
  CardEntrySchema,
  catalogueArchetypes,
  collapseTwin,
  createBackup,
  currentList,
  type FormatName,
  FormatSchema,
  headToHead,
  type Match,
  type MetagameCatalogue,
  MetagameClassifier,
  mergeCustomArchetypes,
  mergeLandTypes,
  parseBackup,
  parseCustomArchetypes,
  parseLandTypes,
  removeCustomArchetype,
  renameCustomArchetype,
  telemetryEventsFor,
} from '@taplens/shared';
import { API_CONTRACT, CONTRACT_VERSION, ENDSTEP_ORIGIN } from '@taplens/shared/endstep';
import { isLoopbackUrl } from '@taplens/shared/env';
import { isFormat } from '@taplens/shared/formats';
import { customArchetypeFormat } from '@taplens/shared/other-archetype';
import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import * as z from 'zod/mini';
import { type ChangeTracker, wireAccount } from '../lib/account/background-account';
import { BugReportClient } from '../lib/bug-report/bug-report-client';
import { type DashboardTabsApi, openDashboard } from '../lib/dashboard-tab';
import { TapLensDatabase } from '../lib/db/database';
import { DexieDeckRepository } from '../lib/db/deck-repository';
import { DexieGuideRepository } from '../lib/db/guide-repository';
import { DexieMatchRepository } from '../lib/db/match-repository';
import {
  createMigrationGuard,
  fallbackSnapshotStore,
  idbSnapshotStore,
  PreMigrationSnapshotSchema,
} from '../lib/db/migration-guard';
import {
  captureClientDeck,
  forgetLiveSwap,
  type LiveSwapStorage,
  listDeckMatchups,
  recognizeLive,
  recordLiveSwap,
  suggestSideboard,
} from '../lib/decks/client-deck-service';
import { decksToRead, markDecksRead } from '../lib/decks/deck-index';
import { syncDeckLibrary } from '../lib/decks/deck-library-sync';
import { assignDeck, mergeDecks, setDeckFormat } from '../lib/decks/deck-management';
import { importDeck, MAX_DECKLIST_TEXT } from '../lib/decks/deck-service';
import { buildGuide, buildGuideImport } from '../lib/decks/guide-service';
import { liveSideboardSwaps } from '../lib/decks/live-swaps-storage';
import { enrichCompletedMatch } from '../lib/decks/match-enrichment';
import { buildSnapshot, DiagnosticLogger } from '../lib/diagnostics/logger';
import { ACCOUNT_SYNC, BUILD_ID, env } from '../lib/env';
import { StorageFullError } from '../lib/errors';
import { createHistoryImport } from '../lib/history/history-import';
import { historyImportItem, historyTombstonesItem } from '../lib/history/history-storage';
import { normalizeMatchNote } from '../lib/match-note';
import { onMessage } from '../lib/messaging';
import { CatalogueSync, loadBundledCatalogue } from '../lib/metagame/catalogue-sync';
import { releaseCustomArchetype } from '../lib/metagame/custom-archetype-service';
import { EndstepMetagameSync } from '../lib/metagame/endstep-metagame-sync';
import { isFirefox } from '../lib/platform';
import { createOpponentKeys } from '../lib/privacy/opponent-key';
import { opponentKeyItem } from '../lib/privacy/opponent-key-storage';
import {
  activeDeckId,
  customArchetypes,
  endstepDeckIndex,
  liveMetagameCache,
  metagameCache,
  overlayCollapsed,
  pendingUpdateVersion,
  preMigrationSnapshot,
  telemetryOptIn,
} from '../lib/settings';
import { computeStatsSummary } from '../lib/stats-service';
import {
  hasAccountDataConsent,
  hasTechnicalDataConsent,
  type PermissionsApi,
} from '../lib/telemetry/firefox-consent';
import { TelemetryClient } from '../lib/telemetry/telemetry-client';
import { landTypesItem } from '../lib/tracking/land-types-storage';
import { createMatchDrafts, type DraftStoragePort } from '../lib/tracking/match-drafts';
import { matchDraftsItem } from '../lib/tracking/match-drafts-storage';
import { probeLiveContentScript, reattachOpenTabs } from '../lib/tracking/reattach';

/** Bundled seed catalogue: a public asset of the build (build:publicAssets), read locally. */
const BUNDLED_CATALOGUE_PATH = '/meta/archetypes.json';
const getUrl = browser.runtime.getURL as (path: string) => string;

const RemovedCardsSchema = z.array(CardEntrySchema).check(z.maxLength(30));

/** The format a custom deck name was created in (ADR-0045), or undefined. */
const customFormat = (id: string): FormatName | undefined => {
  const format = customArchetypeFormat(id);
  return isFormat(format) ? format : undefined;
};

/** Composition root: wires adapters (Dexie, storage, network) to message handlers. */
export default defineBackground({
  type: 'module',
  main() {
    // First, so even a page of another build gets an answer it can act on (ADR-0037).
    onMessage('runtime:build', () => BUILD_ID);
    // Zero data loss across updates: a copy of the user's data is saved before any schema upgrade,
    // and rows an upgrade lost are put back from it (migration-guard.ts).
    const db: TapLensDatabase = new TapLensDatabase('taplens', {
      migrationGuard: createMigrationGuard({
        factory: indexedDB,
        store: fallbackSnapshotStore(
          {
            save: (snapshot) => preMigrationSnapshot.setValue(snapshot),
            load: async () => {
              const parsed = PreMigrationSnapshotSchema.safeParse(await preMigrationSnapshot.getValue());
              return parsed.success ? parsed.data : null;
            },
          },
          idbSnapshotStore(indexedDB),
        ),
        log: (level, code, message) => logger.log(level, code, message),
      }),
    });
    const logger = new DiagnosticLogger(db);
    const liveSwaps: LiveSwapStorage = liveSideboardSwaps;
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

    // Metagame catalogue (ADR-0019): bundled seed, refreshed from our site at most once a day,
    // never during a match. A build pointed at a local dev site never asks it: the seed comes from
    // the same repository as the local copy, and a dev server that is down (or answers without CORS)
    // must not leave network errors in the service worker.
    let bundled: ReturnType<typeof loadBundledCatalogue> | null = null;
    const metagame = new CatalogueSync({
      url: isLoopbackUrl(env.WXT_SITE_URL) ? null : `${env.WXT_SITE_URL}/meta/archetypes.json`,
      storage: metagameCache,
      bundled: () => {
        bundled ??= loadBundledCatalogue(getUrl(BUNDLED_CATALOGUE_PATH)).catch((error: unknown) => {
          bundled = null;
          throw error;
        });
        return bundled;
      },
    });
    // The game client's own public metagame (ADR-0026) on top of it: the player's formats first.
    const liveMetagame = new EndstepMetagameSync({
      storage: liveMetagameCache,
      keepAlive: () => browser.runtime.getPlatformInfo().catch(() => undefined),
      priority: async () => [...new Set((await decks.list()).map((d): FormatName => d.format))],
    });
    let liveInUse: { catalogue: MetagameCatalogue; classifier: MetagameClassifier } | null = null;
    /** The catalogue every consumer uses: published/bundled, with the client's live formats in place. */
    const catalogueInUse = async () => {
      const base = await metagame.current();
      const catalogue = await liveMetagame.apply(base.catalogue);
      if (catalogue === base.catalogue) return base;
      if (liveInUse?.catalogue !== catalogue)
        liveInUse = { catalogue, classifier: new MetagameClassifier(catalogue) };
      return liveInUse;
    };
    // Fire and forget, so it must never leave an unhandled rejection in the service worker (shown
    // as an error in chrome://extensions): a failed check is a diagnostic entry, not an error.
    const refreshCatalogue = () => {
      void metagame
        .refresh()
        .then(async (result) => {
          if (result.status === 'failed')
            await logger.log(
              'warn',
              'metagame.refresh-failed',
              `reason=${result.reason} http=${result.httpStatus ?? '-'}`,
            );
          else if (result.status === 'updated')
            await logger.log('info', 'metagame.updated', `catalogue ${result.version}`);
        })
        .catch(() => undefined);
      refreshLive();
    };
    /** The client's live metagame only (ADR-0026, ADR-0048): at most once an hour. */
    const refreshLive = () => {
      void liveMetagame
        .refresh()
        .then(async (result) => {
          if (result.status === 'failed')
            await logger.log('warn', 'metagame.live-failed', `reason=${result.reason}`);
          else if (result.status === 'done' && result.updated.length > 0)
            await logger.log(
              'info',
              'metagame.live-updated',
              // unfinished: the previous run was interrupted (its service worker stopped) and read again.
              `formats=${result.updated.join(',')} pending=${result.pending}${result.unfinished ? ' unfinished' : ''}`,
            );
        })
        .catch(() => undefined);
    };

    const saveCompletedMatch = async (data: Match) => {
      try {
        const deckId = await activeDeckId.getValue().catch(() => '');
        const activeDeck = deckId ? await decks.get(deckId) : undefined;
        const { catalogue, classifier } = await catalogueInUse();
        const enriched = enrichCompletedMatch(data, {
          catalogue,
          classifier,
          activeDeck,
          decks: await decks.list(),
          now: () => new Date(),
          newId: () => crypto.randomUUID(),
        });
        if (enriched.deck) {
          await decks.save(enriched.deck);
          changed('decks', [enriched.deck.id]);
        }
        // A note the player wrote meanwhile survives a later save of the same match (reconnect replay).
        const note = (await matches.get(data.id))?.note;
        const withNote = note && !enriched.match.note ? { ...enriched.match, note } : enriched.match;
        // Another record of the same client match (another tab): one record, the fuller (ADR-0063).
        const stored = collapseTwin(withNote.endstepMatchId ? await matches.list() : [], withNote);
        await matches.save(stored);
        changed('matches', [stored.id]);
        // Saved with its sideboarding: the live stand-in (ADR-0037) is no longer needed.
        await forgetLiveSwap(data.id, liveSwaps).catch(() => undefined);
      } catch (error) {
        if (error instanceof StorageFullError) {
          await logger.log('error', 'storage.quota-exceeded', 'match not saved: storage quota exceeded');
        }
        throw error;
      }
      refreshCatalogue(); // the match is over: a good moment for the daily check
    };
    onMessage('match:save', ({ data }) => saveCompletedMatch(data));

    // The match in progress of each tab (ADR-0060): survives a reload, an update, a tab closed by mistake.
    const drafts = createMatchDrafts({
      storage: matchDraftsItem as unknown as DraftStoragePort,
      now: () => Date.now(),
      saveMatch: saveCompletedMatch,
      report: (level, code, message) => void logger.log(level, code, message),
    });
    onMessage('match:draft-save', ({ data, sender }) =>
      sender.tab?.id === undefined ? undefined : drafts.save(sender.tab.id, data),
    );
    onMessage('match:draft-clear', ({ sender }) =>
      sender.tab?.id === undefined ? undefined : drafts.clear(sender.tab.id),
    );
    onMessage('match:draft-take', ({ sender }) =>
      sender.tab?.id === undefined ? null : drafts.take(sender.tab.id),
    );
    onMessage('match:draft-claim', ({ data, sender }) =>
      sender.tab?.id === undefined || typeof data !== 'string' ? false : drafts.claim(sender.tab.id, data),
    );
    onMessage('match:draft-release', ({ data, sender }) =>
      sender.tab?.id === undefined || typeof data !== 'string'
        ? undefined
        : drafts.release(sender.tab.id, data),
    );
    browser.tabs.onRemoved.addListener((tabId) => void drafts.orphanTab(tabId).catch(() => undefined));

    // Opponents' keyed fingerprints (ADR-0063): the device key never leaves this worker.
    const opponentKeys = createOpponentKeys({
      load: () => opponentKeyItem.getValue(),
      save: (key) => opponentKeyItem.setValue(key),
      crypto,
    });
    onMessage('opponent:key', ({ data }) => opponentKeys.keyFor(data).catch(() => null));
    // The record against an opponent, by fingerprint only (ADR-0063), with their deck's name last time.
    onMessage('match:head-to-head', async ({ data }) => {
      if (typeof data !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(data)) return null;
      const met = headToHead(await matches.list(), data);
      if (!met) return null;
      const id = met.last?.opponentArchetypeId;
      const name = id
        ? (catalogueArchetypes((await catalogueInUse()).catalogue).find((a) => a.id === id)?.name ??
          (await readCustom()).find((c) => c.id === id)?.name)
        : undefined;
      return {
        wins: met.wins,
        losses: met.losses,
        draws: met.draws,
        ...(name ? { lastArchetype: name } : {}),
      };
    });

    // The player's past matches, from the client's history, only when they ask (ADR-0063).
    const historyImport = createHistoryImport({
      state: historyImportItem,
      tombstones: historyTombstonesItem,
      matches,
      decks,
      keyFor: (name) => opponentKeys.keyFor(name).catch(() => null),
      now: () => Date.now(),
      newId: () => crypto.randomUUID(),
      changed: (ids) => changed('matches', ids),
    });
    onMessage('history:start', async () => {
      await historyImport.start();
      await browser.tabs.create({ url: `${ENDSTEP_ORIGIN}${API_CONTRACT.historyPage}` });
    });
    onMessage('history:stop', () => historyImport.stop());
    onMessage('history:status', () => historyImport.status());
    onMessage('history:page', ({ data }) =>
      historyImport.page(typeof data === 'object' && data !== null ? data : {}).catch(() => false),
    );

    // Which of the player's own cards are lands, learnt in play (ADR-0062): one write at a time.
    const readLandTypes = async () => parseLandTypes(await landTypesItem.getValue().catch(() => ({})));
    let landWrites: Promise<unknown> = Promise.resolve();
    onMessage('cards:land-types', readLandTypes);
    onMessage('cards:learn-lands', ({ data }) => {
      if (!Array.isArray(data) || data.length === 0 || data.length > 500) return;
      const learnt = data.filter(
        (e): e is [string, boolean] =>
          Array.isArray(e) && typeof e[0] === 'string' && typeof e[1] === 'boolean',
      );
      landWrites = landWrites
        .then(async () => landTypesItem.setValue(mergeLandTypes(await readLandTypes(), learnt)))
        .catch(() => undefined);
      return landWrites.then(() => undefined);
    });
    browser.runtime.onStartup.addListener(() => void drafts.orphanAll().catch(() => undefined));
    // Each start of this worker: a closed tab's match that no tab took back in time is ended as left.
    void drafts.sweep().catch(() => undefined);
    // The player's own deck names (ADR-0045): device only, re-validated on every read and write.
    const readCustom = async () => parseCustomArchetypes(await customArchetypes.getValue().catch(() => []));
    onMessage('archetypes:custom', readCustom);
    onMessage('archetypes:add-custom', async ({ data }) => {
      if (typeof data?.name !== 'string' || !isFormat(data.format)) return null;
      const match = typeof data.matchId === 'string' ? await matches.get(data.matchId) : undefined;
      const format = match && match.format !== 'other' ? match.format : data.format;
      const current = await readCustom();
      const result = addCustomArchetype(
        current,
        { name: data.name.slice(0, 500), format },
        {
          catalogue: catalogueArchetypes((await catalogueInUse()).catalogue, format),
          randomId: () =>
            Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join(''),
        },
      );
      if (!result.ok) return null;
      if (result.list.length > current.length) await customArchetypes.setValue(result.list);
      return result.archetype;
    });
    onMessage('archetypes:rename-custom', async ({ data }) => {
      const current = await readCustom();
      const format = current.find((a) => a.id === data?.id)?.format;
      if (typeof data?.id !== 'string' || typeof data.name !== 'string' || !format)
        return { ok: false, reason: 'missing' as const };
      const result = renameCustomArchetype(
        current,
        { id: data.id, name: data.name.slice(0, 500) },
        { catalogue: catalogueArchetypes((await catalogueInUse()).catalogue, format) },
      );
      if (!result.ok) return result;
      await customArchetypes.setValue(result.list);
      return { ok: true };
    });
    onMessage('archetypes:delete-custom', async ({ data }) => {
      if (typeof data !== 'string') return;
      // Matches and guides first: the name goes last, so no match is ever left with an unnamed id.
      const released = await releaseCustomArchetype(data, { matches, guides, live: liveSwaps });
      if (released.matches.length > 0) changed('matches', released.matches);
      if (released.guides.length > 0) changed('guides', released.guides);
      await customArchetypes.setValue(removeCustomArchetype(await readCustom(), data));
    });
    onMessage('metagame:catalogue', async ({ sender }) => {
      // Extension pages (popup, dashboard) may trigger the daily check of our site; the overlay, which
      // asks at each game, only the background's read of the client's live metagame (ADR-0048, at most
      // hourly as before), whose result the overlay picks up at its next game.
      if (sender.tab) refreshLive();
      else refreshCatalogue();
      return (await catalogueInUse()).catalogue;
    });
    // The overlay's header logo: the dashboard opens right after the game's tab, which stays its opener
    // (or in a regular window when the game's cannot take tabs). Failures are logged, then rethrown.
    onMessage('dashboard:open', async ({ sender }) => {
      try {
        const placed = await openDashboard(
          getUrl('/dashboard.html'),
          sender.tab,
          browser as unknown as DashboardTabsApi,
        );
        if (placed !== 'next-to-game') await logger.log('info', 'dashboard.opened', `where=${placed}`);
      } catch (error) {
        await logger.log('warn', 'dashboard.open-failed', error instanceof Error ? error.message : '?');
        throw error;
      }
    });
    onMessage('match:set-format', async ({ data }) => {
      const match = await matches.get(data.id);
      const format = FormatSchema.safeParse(data.format);
      if (!match || !format.success) return;
      await matches.save({ ...match, format: format.data, formatSource: 'user' });
      changed('matches', [match.id]);
    });
    onMessage('match:set-deck', async ({ data }) => {
      const match = await matches.get(data.id);
      if (!match) return;
      const { deckId: _deck, deckRevisionId: _revision, deckLink: _link, ...rest } = match;
      const deck = data.deckId ? await decks.get(data.deckId) : undefined;
      await matches.save(deck ? { ...rest, deckId: deck.id, deckLink: 'user' } : rest);
      changed('matches', [match.id]);
    });
    onMessage('match:set-note', async ({ data }) => {
      const match = await matches.get(data.id);
      if (!match) return;
      const { note: _old, ...rest } = match;
      const note = normalizeMatchNote(data.note);
      await matches.save(note ? { ...rest, note } : rest);
      changed('matches', [match.id]);
    });
    onMessage('deck:rename', async ({ data }) => {
      const deck = await decks.get(data.id);
      const name = data.name.trim();
      if (!deck || name.length === 0) return;
      await decks.save({ ...deck, name: name.slice(0, 120), updatedAt: new Date().toISOString() });
      changed('decks', [deck.id]);
    });
    onMessage('deck:index', ({ data }) => decksToRead(data, { storage: endstepDeckIndex, now: Date.now }));
    onMessage('deck:sync-library', async ({ data }) => {
      const { result, savedIds } = await syncDeckLibrary(data, {
        decks,
        now: () => new Date(),
        newId: () => crypto.randomUUID(),
      });
      if (savedIds.length > 0) changed('decks', savedIds);
      if (result.ok)
        await markDecksRead(
          (Array.isArray(data) ? data : []).flatMap((d: unknown) =>
            typeof d === 'object' && d !== null && typeof (d as { id?: unknown }).id === 'string'
              ? [(d as { id: string }).id]
              : [],
          ),
          { storage: endstepDeckIndex, now: Date.now },
        );
      if (result.ok && result.created + result.revised + result.updated > 0)
        await logger.log(
          'info',
          'decks.synced',
          `created=${result.created} revised=${result.revised} updated=${result.updated}`,
        );
      return result;
    });
    onMessage('deck:revision-set-removed', async ({ data }) => {
      const deck = await decks.get(data.deckId);
      const removed = RemovedCardsSchema.safeParse(data.removed);
      if (!deck || !removed.success || !deck.revisions?.some((r) => r.id === data.revisionId)) return;
      const revisions = deck.revisions.map((r) =>
        r.id === data.revisionId ? { ...r, removed: removed.data } : r,
      );
      await decks.save({ ...deck, revisions, updatedAt: new Date().toISOString() });
      changed('decks', [deck.id]);
    });
    onMessage('stats:summary', () => computeStatsSummary(matches));
    onMessage('deck:list', () => decks.list());
    onMessage('deck:analyze', async ({ data }) =>
      analyzeDecklist(String(data).slice(0, MAX_DECKLIST_TEXT), (await catalogueInUse()).catalogue.legality),
    );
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

    onMessage('sideboard:matchups', async ({ data }) => {
      const { catalogue, classifier } = await catalogueInUse();
      return listDeckMatchups(data, {
        decks,
        guides,
        matches,
        classifier,
        formatOf: (id) => archetypeFormat(catalogue, id) ?? customFormat(id),
        live: liveSwaps,
      });
    });
    onMessage('sideboard:observed', async ({ data }) => {
      await recordLiveSwap(data, { storage: liveSwaps, now: () => new Date() }).catch(() => undefined);
    });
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
    onMessage('guide:import', async ({ data }) => {
      const { catalogue } = await catalogueInUse();
      // Only names that exist now: a custom id deleted meanwhile is not an opponent any more.
      const custom = await readCustom();
      const result = buildGuideImport(data, await decks.get(data?.deckId), {
        now: () => new Date(),
        newId: () => crypto.randomUUID(),
        formatOf: (id) => archetypeFormat(catalogue, id) ?? custom.find((a) => a.id === id)?.format,
      });
      if (!result.ok) return result;
      const saved = await guides.saveMany(result.guides);
      changed(
        'guides',
        saved.map((g) => g.id),
      );
      return { ok: true as const, saved: saved.length };
    });
    onMessage('guide:delete', async ({ data }) => {
      await guides.remove(data);
      changed('guides', [data]);
    });
    onMessage('deck:active', async () => {
      const deckId = await activeDeckId.getValue().catch(() => '');
      const deck = deckId ? await decks.get(deckId) : undefined;
      return deck
        ? {
            id: deck.id,
            name: deck.name,
            format: deck.format,
            mainboard: currentList(deck).map(({ name, count }) => ({ name, count })),
          }
        : null;
    });
    onMessage('deck:capture-match', async ({ data }) => {
      const { catalogue, classifier } = await catalogueInUse();
      const { result, savedId, supersededId } = await captureClientDeck(data, {
        catalogue,
        classifier,
        decks,
        now: () => new Date(),
        newId: () => crypto.randomUUID(),
      });
      if (savedId) {
        changed('decks', supersededId ? [savedId, supersededId] : [savedId]);
        await logger.log('info', 'decks.captured', `badge=${result?.badge.kind ?? '-'}`);
      }
      return result;
    });
    onMessage('deck:match-live', ({ data }) => recognizeLive(data, { decks }));
    onMessage('sideboard:suggest', async ({ data }) => {
      const { catalogue, classifier } = await catalogueInUse();
      return suggestSideboard(data, {
        decks,
        guides,
        matches,
        classifier,
        formatOf: (id) => archetypeFormat(catalogue, id) ?? customFormat(id),
        activeDeckId: () => activeDeckId.getValue(),
      });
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
      const doomed = await matches.get(data);
      // An import never brings back a match the player deleted (ADR-0063).
      if (doomed) await historyImport.tombstone(doomed).catch(() => undefined);
      await matches.remove(data);
      changed('matches', [data]);
    });
    onMessage('backup:export', async () =>
      createBackup(await matches.list(), await decks.list(), new Date(), {
        guides: await guides.listAll(),
        customArchetypes: await readCustom(),
        activeDeckId: await activeDeckId.getValue().catch(() => ''),
      }),
    );
    onMessage('backup:import', async ({ data }) => {
      const parsed = parseBackup(data);
      if (!parsed.ok) return parsed;
      const custom = mergeCustomArchetypes(await readCustom(), parsed.customArchetypes);
      const to = (id: string) => custom.remap.get(id) ?? id;
      try {
        // Names first: no imported match or guide ever points at a custom id without its name.
        if (custom.added > 0) await customArchetypes.setValue(custom.list);
        // Same id ⇒ the imported row replaces the local one (idempotent re-import); a guide replaces
        // the local one for its deck × archetype.
        for (const match of parsed.matches)
          await matches.save(
            match.opponentArchetypeId
              ? { ...match, opponentArchetypeId: to(match.opponentArchetypeId) }
              : match,
          );
        for (const deck of parsed.decks) await decks.save(deck);
        for (const guide of parsed.guides)
          await guides.replace({ ...guide, opponentArchetypeId: to(guide.opponentArchetypeId) });
        // The active deck only where none is chosen yet, and only a deck that is there.
        const active = parsed.activeDeckId;
        if (active && !(await activeDeckId.getValue().catch(() => '')) && (await decks.get(active)))
          await activeDeckId.setValue(active);
        changed(
          'matches',
          parsed.matches.map((m) => m.id),
        );
        changed(
          'decks',
          parsed.decks.map((d) => d.id),
        );
        changed(
          'guides',
          parsed.guides.map((g) => g.id),
        );
      } catch {
        return { ok: false, reason: 'storage' } as const;
      }
      return {
        ok: true,
        matches: parsed.matches.length,
        decks: parsed.decks.length,
        guides: parsed.guides.length,
        skipped: parsed.skipped + custom.skipped,
      } as const;
    });
    const management = { matches, decks, guides, now: () => new Date() };
    onMessage('deck:set-format', async ({ data }) => {
      const id = await setDeckFormat(data, management);
      if (id) changed('decks', [id]);
    });
    onMessage('deck:merge', async ({ data }) => {
      const merged = await mergeDecks(data, management);
      if (!merged) return;
      changed('matches', merged.matches);
      changed('guides', merged.guides);
      changed('decks', [merged.removed, data.into]);
      if ((await activeDeckId.getValue().catch(() => '')) === merged.removed)
        await activeDeckId.setValue(data.into);
    });
    onMessage('matches:assign-deck', async ({ data }) => {
      const assigned = await assignDeck(data, management);
      if (assigned.length > 0) changed('matches', assigned);
      return assigned.length;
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
      if (reason === 'update') void pendingUpdateVersion.removeValue().catch(() => undefined);
      refreshCatalogue();
      // Open game tabs get TapLens back without a reload (ADR-0060). Chromium only: Firefox injects
      // the content scripts into open tabs itself.
      if (!isFirefox && (reason === 'install' || reason === 'update') && browser.scripting)
        void reattachOpenTabs(
          {
            contentScripts: () => browser.runtime.getManifest().content_scripts ?? [],
            queryTabs: (url) => browser.tabs.query({ url }),
            isAttached: async (tabId) => {
              const [probe] = await browser.scripting.executeScript({
                target: { tabId },
                func: probeLiveContentScript,
              });
              return probe?.result === true;
            },
            // Paths read from our own built manifest: WXT's public-path type cannot know them.
            executeScript: (tabId, files, world) =>
              browser.scripting.executeScript({ target: { tabId }, files: files as never[], world }),
          },
          { withTap: reason === 'install' },
        )
          .then(({ attached, failed }) =>
            logger.log('info', 'lifecycle.reattached', `tabs=${attached} failed=${failed}`),
          )
          .catch(() => undefined);
    });
    // A store update held back while TapLens is busy (ADR-0052): the dashboard shows its number.
    // Chromium only: there a MV3 worker's update waits for idle with or without this listener, while
    // Firefox would hold the update until the next browser restart just because someone listens.
    if (!isFirefox) {
      browser.runtime.onUpdateAvailable.addListener(({ version }) => {
        void logger.log('info', 'lifecycle.update-available', `version=${version}`);
        void pendingUpdateVersion.setValue(version).catch(() => undefined);
      });
    }
    browser.runtime.onStartup.addListener(() => refreshCatalogue());
    // Every worker start (ADR-0048): a live run a stopped worker never finished goes on at once; any
    // other start is skipped by the hourly gate, without a request.
    refreshLive();
  },
});
