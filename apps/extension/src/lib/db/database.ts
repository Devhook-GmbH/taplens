import type { Deck, DiagnosticEvent, Match, SideboardGuide } from '@taplens/shared';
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
  decks!: EntityTable<Deck, 'id'>;
  guides!: EntityTable<SideboardGuide, 'id'>;

  constructor(name = 'taplens') {
    super(name);
    this.version(1).stores({
      matches: 'id, startedAt, deckId, opponentArchetypeId, format',
      diagnostics: '++id, ts, level',
    });
    // v2: imported decklists (Step 2). Additive: existing tables and rows are untouched.
    this.version(2).stores({ decks: 'id, name, updatedAt' });
    // v3: sideboard guides, one per deck × opponent archetype (Step 4). Additive.
    this.version(3).stores({ guides: 'id, deckId, &[deckId+opponentArchetypeId]' });
  }
}
