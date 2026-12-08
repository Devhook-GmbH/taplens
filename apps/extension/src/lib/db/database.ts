import type { DiagnosticEvent, Match } from '@taplens/shared';
import Dexie, { type EntityTable } from 'dexie';

export interface DiagnosticRow extends DiagnosticEvent {
  id?: number;
}

/**
 * Local-first storage (IndexedDB, extension origin). Only the background service worker and
 * extension pages open it; content scripts go through typed messaging.
 * Schema changes = new `.version(n)` with an upgrade function — never edit an existing version.
 */
export class TapLensDatabase extends Dexie {
  matches!: EntityTable<Match, 'id'>;
  diagnostics!: EntityTable<DiagnosticRow, 'id'>;

  constructor(name = 'taplens') {
    super(name);
    this.version(1).stores({
      matches: 'id, startedAt, deckId, opponentArchetypeId, format',
      diagnostics: '++id, ts, level',
    });
  }
}
