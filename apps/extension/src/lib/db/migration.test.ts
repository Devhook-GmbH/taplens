import { DeckSchema, MatchSchema, SideboardGuideSchema } from '@taplens/shared';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  activeDeckId,
  localePreference,
  overlayCollapsed,
  overlayPosition,
  telemetryOptIn,
  themePreference,
} from '../settings';
import { nativeVersion, SCHEMA_HISTORY, SCHEMA_VERSION, TapLensDatabase } from './database';
import { DexieDeckRepository } from './deck-repository';
import v020 from './fixtures/v0.2.0.json';
import v030 from './fixtures/v0.3.0.json';
import { DexieGuideRepository } from './guide-repository';
import { DexieMatchRepository } from './match-repository';
import {
  createMigrationGuard,
  fallbackSnapshotStore,
  idbSnapshotStore,
  type PreMigrationSnapshot,
  restoreMissingRows,
  type SnapshotStore,
} from './migration-guard';

/**
 * Zero data loss across extension updates (CI gate): databases and chrome.storage.local exactly as
 * released versions left them are opened by the current storage layer, and every match, deck,
 * revision, guide and setting must come back unchanged.
 */

type Fixture = typeof v020 | typeof v030;

const memoryStore = (): SnapshotStore & { saved: PreMigrationSnapshot[] } => {
  const saved: PreMigrationSnapshot[] = [];
  return {
    saved,
    save: async (snapshot) => {
      saved.push(structuredClone(snapshot));
    },
    load: async () => saved.at(-1) ?? null,
  };
};

/** Writes a fixture with the schema history of the release that produced it (no current code). */
const seed = async (fixture: Fixture): Promise<string> => {
  const name = `migration-${crypto.randomUUID()}`;
  const old = new Dexie(name);
  for (const { version, stores } of SCHEMA_HISTORY.filter((v) => v.version <= fixture.schemaVersion))
    old.version(version).stores(stores);
  await old.open();
  for (const [table, rows] of Object.entries(fixture.indexedDb)) await old.table(table).bulkAdd(rows);
  old.close();
  await fakeBrowser.storage.local.set(fixture.storageLocal);
  return name;
};

const open = (name: string, store: SnapshotStore, log = vi.fn(async () => undefined)) =>
  new TapLensDatabase(name, { migrationGuard: createMigrationGuard({ factory: indexedDB, store, log }) });

const byId = <T extends { id: string }>(rows: readonly T[]) =>
  [...rows].sort((a, b) => a.id.localeCompare(b.id));

const expectEverythingPreserved = async (db: TapLensDatabase, fixture: Fixture) => {
  const corrupt = vi.fn();
  const matches = await new DexieMatchRepository(db, corrupt).list();
  expect(byId(matches)).toEqual(byId(fixture.indexedDb.matches));
  const tables = fixture.indexedDb as Partial<typeof v030.indexedDb>;
  expect(byId(await new DexieDeckRepository(db, corrupt).list())).toEqual(byId(tables.decks ?? []));
  for (const guide of tables.guides ?? [])
    expect(await new DexieGuideRepository(db, corrupt).find(guide.deckId, guide.opponentArchetypeId)).toEqual(
      guide,
    );
  expect(await db.diagnostics.count()).toBe(fixture.indexedDb.diagnostics.length);
  expect(corrupt).not.toHaveBeenCalled();
};

beforeEach(() => {
  fakeBrowser.reset();
});

describe('schema history', () => {
  it('is append-only: released versions are never edited or removed', () => {
    expect(SCHEMA_HISTORY.slice(0, 3)).toEqual([
      {
        version: 1,
        stores: {
          matches: 'id, startedAt, deckId, opponentArchetypeId, format',
          diagnostics: '++id, ts, level',
        },
      },
      { version: 2, stores: { decks: 'id, name, updatedAt' } },
      { version: 3, stores: { guides: 'id, deckId, &[deckId+opponentArchetypeId]' } },
    ]);
    expect(SCHEMA_HISTORY.map((v) => v.version)).toEqual(SCHEMA_HISTORY.map((_, i) => i + 1));
  });

  it('fixtures are real rows of their release, valid for today’s schemas too', () => {
    for (const row of v030.indexedDb.matches) expect(MatchSchema.safeParse(row).success).toBe(true);
    for (const row of v030.indexedDb.decks) expect(DeckSchema.safeParse(row).success).toBe(true);
    for (const row of v030.indexedDb.guides) expect(SideboardGuideSchema.safeParse(row).success).toBe(true);
  });
});

describe.each([v020, v030])('update from $release', (fixture) => {
  it('keeps 100% of the IndexedDB data', async () => {
    const name = await seed(fixture);
    const db = open(name, memoryStore());
    await expectEverythingPreserved(db, fixture);
    expect(db.verno).toBe(SCHEMA_VERSION);
    db.close();
  });

  it('keeps every chrome.storage.local setting, and never turns telemetry on by itself', async () => {
    await seed(fixture);
    expect(await overlayCollapsed.getValue()).toBe(true);
    expect(await localePreference.getValue()).toBe('it');
    // 0.2.0 stored the old opt-OUT flag (false = sending allowed): it must never count as consent.
    expect(await telemetryOptIn.getValue()).toBe(fixture.release === '0.3.0');
    if (fixture.release === '0.3.0') {
      expect(await activeDeckId.getValue()).toBe(v030.storageLocal['deck.active.v1']);
      expect(await overlayPosition.getValue()).toEqual({ x: 24, y: 96 });
      expect(await themePreference.getValue()).toBe('light');
    }
  });
});

describe('pre-migration snapshot', () => {
  it('is saved from the old database before the upgrade, with every user row', async () => {
    const name = await seed(v020);
    const store = memoryStore();
    const db = open(name, store);
    // No explicit open: Dexie's auto-open must still wait for the snapshot.
    await db.matches.count();
    expect(store.saved).toHaveLength(1);
    const [snapshot] = store.saved;
    expect(snapshot).toMatchObject({
      format: 1,
      database: name,
      fromVersion: nativeVersion(1),
      toVersion: nativeVersion(SCHEMA_VERSION),
    });
    expect(byId(snapshot?.tables.matches as typeof v020.indexedDb.matches)).toEqual(
      byId(v020.indexedDb.matches),
    );
    expect(snapshot?.tables).not.toHaveProperty('diagnostics');
    db.close();
  });

  it('is not taken on a fresh install or when the schema is already current', async () => {
    const store = memoryStore();
    const fresh = open(`fresh-${crypto.randomUUID()}`, store);
    await fresh.matches.count();
    fresh.close();
    const name = await seed(v030);
    const current = open(name, store);
    await current.matches.count();
    current.close();
    expect(store.saved).toEqual([]);
  });

  it('a snapshot that cannot be saved never blocks the update, and is reported', async () => {
    const name = await seed(v020);
    const log = vi.fn(async () => undefined);
    const db = open(
      name,
      { save: () => Promise.reject(new Error('QUOTA_BYTES quota exceeded')), load: async () => null },
      log,
    );
    await expectEverythingPreserved(db, v020);
    expect(log).toHaveBeenCalledWith('warn', 'storage.snapshot-failed', expect.any(String));
    db.close();
  });

  it('falls back to the backup database when chrome.storage.local is full', async () => {
    const backup = idbSnapshotStore(indexedDB, `backup-${crypto.randomUUID()}`);
    const store = fallbackSnapshotStore(
      { save: () => Promise.reject(new Error('QUOTA_BYTES quota exceeded')), load: async () => null },
      backup,
    );
    const name = await seed(v020);
    const db = open(name, store);
    await db.matches.count();
    expect((await store.load())?.tables.matches).toHaveLength(v020.indexedDb.matches.length);
    db.close();
  });

  it('puts back rows a faulty upgrade lost', async () => {
    const name = await seed(v030);
    /** A future version whose upgrade wrongly wipes matches and guides. */
    class FaultyUpdate extends TapLensDatabase {
      constructor(store: SnapshotStore, log: () => Promise<undefined>) {
        super(name, { migrationGuard: createMigrationGuard({ factory: indexedDB, store, log }) });
        this.version(SCHEMA_VERSION + 1)
          .stores({})
          .upgrade(async (tx) => {
            await tx.table('matches').clear();
            await tx.table('guides').clear();
          });
      }
    }
    const log = vi.fn(async () => undefined);
    const db = new FaultyUpdate(memoryStore(), log);
    await expectEverythingPreserved(db, v030);
    expect(log).toHaveBeenCalledWith(
      'error',
      'storage.rows-restored',
      expect.stringContaining(`matches=${v030.indexedDb.matches.length}`),
    );
    db.close();
  });

  it('restoring never overwrites rows that exist', async () => {
    const name = await seed(v030);
    const db = new TapLensDatabase(name);
    const [first] = v030.indexedDb.matches;
    if (!first) throw new Error('fixture');
    await db.matches.update(first.id, { opponentArchetypeId: 'edited-after-upgrade' });
    const restored = await restoreMissingRows(db, {
      format: 1,
      database: name,
      fromVersion: 10,
      toVersion: 30,
      takenAt: '2026-12-14T00:00:00.000Z',
      tables: v030.indexedDb,
    });
    expect(restored).toEqual({});
    expect((await db.matches.get(first.id))?.opponentArchetypeId).toBe('edited-after-upgrade');
    db.close();
  });
});
