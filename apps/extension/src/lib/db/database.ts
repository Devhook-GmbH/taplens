import type { Deck, DiagnosticEvent, Match, SideboardGuide } from '@taplens/shared';
import Dexie, { type EntityTable, type PromiseExtended } from 'dexie';

export interface DiagnosticRow extends DiagnosticEvent {
  id?: number;
}

/**
 * Every schema version ever shipped, oldest first. APPEND ONLY: a released version is never edited
 * or removed (migration.test.ts freezes this list), so an extension update can never drop a table
 * or an index a user's data lives in. A new version only adds stores or indexes; when it must
 * reshape rows, give it an `upgrade` that rewrites them in place, never one that deletes them.
 */
export const SCHEMA_HISTORY = [
  {
    version: 1,
    stores: { matches: 'id, startedAt, deckId, opponentArchetypeId, format', diagnostics: '++id, ts, level' },
  },
  // v2: imported decklists (Step 2). Additive: existing tables and rows are untouched.
  { version: 2, stores: { decks: 'id, name, updatedAt' } },
  // v3: sideboard guides, one per deck × opponent archetype (Step 4). Additive.
  { version: 3, stores: { guides: 'id, deckId, &[deckId+opponentArchetypeId]' } },
] as const satisfies ReadonlyArray<{ version: number; stores: Record<string, string> }>;

export const SCHEMA_VERSION: number = SCHEMA_HISTORY[SCHEMA_HISTORY.length - 1]?.version ?? 1;

/** The IndexedDB version Dexie opens for a schema version (Dexie stores `verno × 10`). */
export const nativeVersion = (schemaVersion: number): number => Math.round(schemaVersion * 10);

/** Tables holding the player's own data; `diagnostics` is a redacted ring buffer, not user data. */
export const USER_DATA_TABLES = ['matches', 'decks', 'guides'] as const;

/**
 * Runs around the first open of the database (migration-guard.ts): `before` sees the database as
 * the previous version left it, before any schema upgrade; `after` runs once it is open, before any
 * other query. `after` must query only through the instance it receives, and must not await work
 * that goes through another instance (such as the diagnostic logger): that would deadlock.
 */
export interface MigrationGuard {
  before(input: { name: string; targetNativeVersion: number }): Promise<void>;
  after(db: TapLensDatabase): Promise<void>;
}

/**
 * Local-first storage (IndexedDB, extension origin). Only the background service worker and
 * extension pages open it; content scripts go through typed messaging.
 */
export class TapLensDatabase extends Dexie {
  matches!: EntityTable<Match, 'id'>;
  diagnostics!: EntityTable<DiagnosticRow, 'id'>;
  decks!: EntityTable<Deck, 'id'>;
  guides!: EntityTable<SideboardGuide, 'id'>;

  readonly #guard: MigrationGuard | undefined;
  #guarded = false;
  #opening: PromiseExtended<Dexie> | null = null;

  constructor(name = 'taplens', options: { migrationGuard?: MigrationGuard } = {}) {
    super(name);
    for (const { version, stores } of SCHEMA_HISTORY) this.version(version).stores(stores);
    this.#guard = options.migrationGuard;
    const guard = this.#guard;
    // Inside 'ready', only the instance Dexie passes in may query (any other waits for 'ready').
    if (guard) this.on('ready', (vip) => guard.after(vip as TapLensDatabase).catch(() => undefined));
  }

  /**
   * With a guard, the first open waits for `guard.before` (it never fails the open), then opens and
   * upgrades. Dexie's auto-open goes through this method too, so a query issued meanwhile waits
   * instead of upgrading the schema first. `guard.after` runs as Dexie's 'ready' handler, so every
   * other query also waits until it is done.
   */
  override open(): PromiseExtended<Dexie> {
    const guard = this.#guard;
    if (this.#opening) return this.#opening;
    if (!guard || this.#guarded) return super.open();
    this.#guarded = true;
    const target = { name: this.name, targetNativeVersion: nativeVersion(this.verno) };
    const opening = Dexie.Promise.resolve(guard.before(target).catch(() => undefined))
      .then(() => super.open())
      .finally(() => {
        this.#opening = null;
      });
    this.#opening = opening;
    return opening;
  }
}
