import * as z from 'zod/mini';
import { type MigrationGuard, type TapLensDatabase, USER_DATA_TABLES } from './database';

/**
 * Zero data loss across extension updates. Before IndexedDB is upgraded to a newer schema, a copy
 * of every user-data table, read as the previous version left it, is saved (chrome.storage.local,
 * or a backup database when that is full). Once the upgrade is done, any row the upgrade lost is
 * put back from that copy. The copy stays until the next upgrade replaces it, so data can still be
 * recovered by hand (restoreMissingRows) if a later bug strikes.
 */

export const PreMigrationSnapshotSchema = z.object({
  format: z.literal(1),
  database: z.string(),
  /** Native IndexedDB versions (Dexie schema version × 10). */
  fromVersion: z.int(),
  toVersion: z.int(),
  takenAt: z.iso.datetime(),
  /** Raw rows per table, as stored; they are validated by the repositories when read back. */
  tables: z.record(z.string(), z.array(z.unknown())),
});
export type PreMigrationSnapshot = z.infer<typeof PreMigrationSnapshotSchema>;

/** Where snapshots go (chrome.storage.local in the extension, memory in tests). */
export interface SnapshotStore {
  save(snapshot: PreMigrationSnapshot): Promise<void>;
  load(): Promise<PreMigrationSnapshot | null>;
}

export type MigrationLog = (
  level: 'info' | 'warn' | 'error',
  code: string,
  message: string,
) => Promise<unknown>;

const request = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

/**
 * Opens an existing database at whatever version it has, without upgrading it; resolves null when
 * there is none (a fresh install), without leaving an empty database behind.
 */
const openExisting = async (factory: IDBFactory, name: string): Promise<IDBDatabase | null> => {
  if (typeof factory.databases === 'function') {
    const known = await factory.databases().catch(() => null);
    if (known && !known.some((info) => info.name === name)) return null;
  }
  return new Promise((resolve) => {
    const req = factory.open(name);
    req.onupgradeneeded = () => req.transaction?.abort();
    req.onsuccess = () => resolve(req.result);
    req.onerror = (event) => {
      event.preventDefault();
      resolve(null);
    };
  });
};

/** Reads the user-data tables of a database older than `targetNativeVersion`; null = nothing to do. */
export const readPreMigrationSnapshot = async (input: {
  factory: IDBFactory;
  name: string;
  targetNativeVersion: number;
  now: () => Date;
}): Promise<PreMigrationSnapshot | null> => {
  const idb = await openExisting(input.factory, input.name);
  if (!idb) return null;
  try {
    if (idb.version === 0 || idb.version >= input.targetNativeVersion) return null;
    const present = USER_DATA_TABLES.filter((table) => idb.objectStoreNames.contains(table));
    const tables: Record<string, unknown[]> = {};
    if (present.length > 0) {
      const tx = idb.transaction(present, 'readonly');
      for (const table of present) tables[table] = await request(tx.objectStore(table).getAll());
    }
    return {
      format: 1,
      database: input.name,
      fromVersion: idb.version,
      toVersion: input.targetNativeVersion,
      takenAt: input.now().toISOString(),
      tables,
    };
  } finally {
    idb.close();
  }
};

/**
 * Puts back every snapshot row whose id is missing from its table. Never overwrites a row that is
 * there (it may have been migrated or edited since). Returns the rows restored per table.
 */
export const restoreMissingRows = async (
  db: TapLensDatabase,
  snapshot: PreMigrationSnapshot,
): Promise<Record<string, number>> => {
  const restored: Record<string, number> = {};
  for (const name of USER_DATA_TABLES) {
    const rows = (snapshot.tables[name] ?? []).filter(
      (row): row is { id: string } =>
        typeof row === 'object' && row !== null && typeof (row as { id?: unknown }).id === 'string',
    );
    if (rows.length === 0) continue;
    const table = db.table(name);
    const existing = await table.bulkGet(rows.map((row) => row.id));
    const missing = rows.filter((_, index) => existing[index] === undefined);
    if (missing.length === 0) continue;
    await table.bulkPut(missing);
    restored[name] = missing.length;
  }
  return restored;
};

/**
 * Snapshot store that prefers chrome.storage.local and falls back to a dedicated backup database
 * when the snapshot cannot be written there (it may not fit: the extension has no
 * `unlimitedStorage` permission, on purpose, as Firefox would prompt for it on update).
 */
export const fallbackSnapshotStore = (primary: SnapshotStore, fallback: SnapshotStore): SnapshotStore => ({
  async save(snapshot) {
    try {
      await primary.save(snapshot);
    } catch {
      // QUOTA_BYTES exceeded (or storage unavailable): keep the copy elsewhere rather than not at all.
      await fallback.save(snapshot);
    }
  },
  async load() {
    const [a, b] = await Promise.all([primary.load().catch(() => null), fallback.load().catch(() => null)]);
    if (!a) return b;
    if (!b) return a;
    return a.takenAt >= b.takenAt ? a : b;
  },
});

/** A snapshot store in its own small IndexedDB database (one record, the latest snapshot). */
export const idbSnapshotStore = (factory: IDBFactory, name = 'taplens-backup'): SnapshotStore => {
  const open = () =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const req = factory.open(name, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('snapshots');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  return {
    async save(snapshot) {
      const idb = await open();
      try {
        const tx = idb.transaction('snapshots', 'readwrite');
        tx.objectStore('snapshots').put(snapshot, 'latest');
        await new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        });
      } finally {
        idb.close();
      }
    },
    async load() {
      const idb = await open();
      try {
        const value = await request(idb.transaction('snapshots').objectStore('snapshots').get('latest'));
        const parsed = PreMigrationSnapshotSchema.safeParse(value);
        return parsed.success ? parsed.data : null;
      } finally {
        idb.close();
      }
    },
  };
};

/**
 * The guard the background passes to TapLensDatabase. Best effort by design: a failed snapshot is
 * logged and the upgrade still runs (IndexedDB upgrades are atomic: a failing upgrade rolls back
 * and leaves the old data as it was), and a failed restore is logged, never thrown.
 */
export const createMigrationGuard = (deps: {
  factory: IDBFactory;
  store: SnapshotStore;
  log: MigrationLog;
  now?: () => Date;
}): MigrationGuard => {
  let snapshot: PreMigrationSnapshot | null = null;
  let failure: string | null = null;
  // Not awaited: the logger writes through its own instance, which waits for 'ready' to finish.
  const log = (...args: Parameters<MigrationLog>): void => {
    void Promise.resolve()
      .then(() => deps.log(...args))
      .catch(() => undefined);
  };
  const count = (s: PreMigrationSnapshot) =>
    Object.entries(s.tables)
      .map(([table, rows]) => `${table}=${rows.length}`)
      .join(' ');
  return {
    async before({ name, targetNativeVersion }) {
      try {
        snapshot = await readPreMigrationSnapshot({
          factory: deps.factory,
          name,
          targetNativeVersion,
          now: deps.now ?? (() => new Date()),
        });
        if (snapshot) await deps.store.save(snapshot);
      } catch (error) {
        failure = error instanceof Error ? error.name : 'unknown';
      }
    },
    async after(db) {
      if (failure) {
        log('warn', 'storage.snapshot-failed', `pre-migration snapshot not saved (${failure})`);
      }
      if (!snapshot) return;
      const taken = snapshot;
      snapshot = null;
      log(
        'info',
        'storage.migrated',
        `schema ${taken.fromVersion / 10} -> ${taken.toVersion / 10}, snapshot ${count(taken)}`,
      );
      try {
        const restored = await restoreMissingRows(db, taken);
        const total = Object.values(restored).reduce((a, b) => a + b, 0);
        if (total > 0) {
          log(
            'error',
            'storage.rows-restored',
            `rows lost by the upgrade restored: ${Object.entries(restored)
              .map(([table, n]) => `${table}=${n}`)
              .join(' ')}`,
          );
        }
      } catch (error) {
        log(
          'error',
          'storage.restore-failed',
          `restore after upgrade failed (${error instanceof Error ? error.name : 'unknown'})`,
        );
      }
    },
  };
};
