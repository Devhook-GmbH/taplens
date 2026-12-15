import { normalizeFormatName } from '../metagame/format-detection.ts';
import type { FormatName } from '../schemas/formats.ts';

/**
 * Strict allow-list projection of the viewer's saved-deck list on endstep.cc (ADR-0022). Meant to run
 * inside the page (MAIN world) on the client's deck-list response, BEFORE anything crosses the bridge,
 * so it is dependency-free (no Zod: tiny bundle) and builds brand-new objects from primitive fields
 * only: deck id, title, format, folder, card names and counts. Whatever is not listed here — tokens,
 * user ids, owners, e-mails, sharing links, timestamps, URLs, unknown fields — never leaves the page.
 *
 * Called by the fetch tap on the client's single-deck response (ADR-0025: `{ id, name, formatId,
 * cards: [{ name, quantity }], sideboard }`, mapped from an open-source tracker of the same client).
 * It tolerates the other common shapes of a deck API too; the bridge and the background re-validate
 * with BridgeExternalDeckSchema anyway. Never throws; anything it does not recognise is skipped.
 */

/** Size limits of the deck-library message: single source for this projection and the Zod schema. */
export const DECK_LIBRARY_LIMITS = {
  decks: 200,
  id: 128,
  name: 120,
  folder: 80,
  card: 200,
  mainEntries: 250,
  sideEntries: 30,
  count: 250,
} as const;

export interface ProjectedCardEntry {
  readonly name: string;
  readonly count: number;
}

/** Same shape as BridgeExternalDeck (deck-library.ts), without importing Zod. */
export interface ProjectedDeck {
  readonly id: string;
  readonly name: string;
  readonly format: FormatName;
  readonly folder: string | null;
  readonly mainboard: ProjectedCardEntry[];
  readonly sideboard: ProjectedCardEntry[];
}

type Dict = Readonly<Record<string, unknown>>;
const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v);

const LIST_KEYS = ['decks', 'data', 'items', 'results'] as const;
const FOLDER_LIST_KEYS = ['folders'] as const;
const ID_KEYS = ['id', 'deckId', 'uuid'] as const;
const NAME_KEYS = ['name', 'title'] as const;
/** `formatId` first: on the game client `format` is the game kind ("constructed"), not the format. */
const FORMAT_KEYS = ['formatId', 'format', 'formatName', 'legality'] as const;
const FOLDER_KEYS = ['folder', 'folderName', 'category', 'tag', 'tags'] as const;
const MAIN_KEYS = ['mainboard', 'mainBoard', 'main', 'maindeck', 'cards'] as const;
/** Commander(s) of a singleton deck, listed apart from `cards` on the game client: part of the deck. */
const COMMANDER_KEYS = ['commanders', 'commander'] as const;
const SIDE_KEYS = ['sideboard', 'sideBoard', 'side'] as const;
const CARD_NAME_KEYS = ['name', 'cardName'] as const;
const COUNT_KEYS = ['count', 'quantity', 'qty', 'amount'] as const;
const BOARD_KEYS = ['board', 'zone', 'section'] as const;
const SIDE_BOARDS = new Set(['side', 'sideboard']);
/** Board labels kept in the mainboard; any other label (maybeboard, tokens…) is not part of the deck. */
const MAIN_BOARDS = new Set(['main', 'mainboard', 'maindeck', 'deck', 'commander', 'commanders']);

const first = (d: Dict, keys: readonly string[]): unknown => {
  for (const key of keys) if (d[key] !== undefined) return d[key];
  return undefined;
};

/** A trimmed string within bounds, or null (`truncate`: cut instead of rejecting). */
const text = (v: unknown, max: number, truncate = false): string | null => {
  if (typeof v !== 'string') return null;
  let s = v.trim();
  if (s.length > max) {
    if (!truncate) return null;
    s = s.slice(0, max).trim();
  }
  return s.length > 0 ? s : null;
};

/** A string, or the `name` of an object (`{ name: 'Modern' }`). */
const label = (v: unknown, max: number, truncate = false): string | null =>
  text(isDict(v) ? v.name : v, max, truncate);

const deckId = (d: Dict): string | null => {
  const v = first(d, ID_KEYS);
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : null;
  if (typeof v !== 'string' || v.trim().length === 0 || v.length > DECK_LIBRARY_LIMITS.id) return null;
  return v;
};

const folderOf = (d: Dict): string | null => {
  const v = first(d, FOLDER_KEYS);
  return label(Array.isArray(v) ? v[0] : v, DECK_LIBRARY_LIMITS.folder, true);
};

/** Absent count ⇒ 1 (singleton lists); present but invalid ⇒ the entry is skipped. */
const countOf = (v: unknown): number | null => {
  if (v === undefined) return 1;
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= DECK_LIBRARY_LIMITS.count ? v : null;
};

type Board = 'main' | 'side';
interface RawEntry {
  readonly name: string;
  readonly count: number;
  readonly board: Board;
}

const entryOf = (v: unknown, fallback: Board): RawEntry | null => {
  // A plain card name: one copy (lists with one name per copy are merged below).
  if (typeof v === 'string') {
    const name = text(v, DECK_LIBRARY_LIMITS.card);
    return name === null ? null : { name, count: 1, board: fallback };
  }
  if (!isDict(v)) return null;
  const card = isDict(v.card) ? v.card : v;
  const name = text(first(card, CARD_NAME_KEYS), DECK_LIBRARY_LIMITS.card);
  const count = countOf(first(v, COUNT_KEYS));
  if (name === null || count === null) return null;
  const rawBoard = first(v, BOARD_KEYS);
  if (rawBoard === undefined) return { name, count, board: fallback };
  if (typeof rawBoard !== 'string') return null;
  const board = rawBoard.trim().toLowerCase();
  if (SIDE_BOARDS.has(board)) return { name, count, board: 'side' };
  return MAIN_BOARDS.has(board) ? { name, count, board: 'main' } : null;
};

/** A list of entries, or an object keyed by card name → count. */
const entriesOf = (v: unknown, fallback: Board): RawEntry[] => {
  if (Array.isArray(v)) return v.map((e) => entryOf(e, fallback)).filter((e): e is RawEntry => e !== null);
  if (!isDict(v)) return [];
  const out: RawEntry[] = [];
  for (const [rawName, rawCount] of Object.entries(v)) {
    const name = text(rawName, DECK_LIBRARY_LIMITS.card);
    const count = typeof rawCount === 'number' ? countOf(rawCount) : null;
    if (name !== null && count !== null) out.push({ name, count, board: fallback });
  }
  return out;
};

/** Merges duplicate names (case-insensitive, first spelling kept), caps counts and entries. */
const board = (entries: readonly RawEntry[], which: Board, max: number): ProjectedCardEntry[] => {
  const merged = new Map<string, { name: string; count: number }>();
  for (const e of entries) {
    if (e.board !== which) continue;
    const key = e.name.toLowerCase();
    const seen = merged.get(key);
    if (seen) seen.count = Math.min(DECK_LIBRARY_LIMITS.count, seen.count + e.count);
    else merged.set(key, { name: e.name, count: e.count });
  }
  return [...merged.values()].slice(0, max).map(({ name, count }) => ({ name, count }));
};

const projectDeck = (v: unknown, inheritedFolder: string | null): ProjectedDeck | null => {
  if (!isDict(v)) return null;
  const id = deckId(v);
  const name = text(first(v, NAME_KEYS), DECK_LIBRARY_LIMITS.name, true);
  // A format we do not name (casual, Canadian Highlander, Momir…) is still the player's deck: 'other'.
  const format =
    FORMAT_KEYS.map((key) => normalizeFormatName(label(v[key], 40))).find((f) => f !== null) ?? 'other';
  if (id === null || name === null) return null;
  const commanders = first(v, COMMANDER_KEYS);
  const entries = [
    ...entriesOf(Array.isArray(commanders) || commanders === undefined ? commanders : [commanders], 'main'),
    ...entriesOf(first(v, MAIN_KEYS), 'main'),
    ...entriesOf(first(v, SIDE_KEYS), 'side'),
  ];
  const mainboard = board(entries, 'main', DECK_LIBRARY_LIMITS.mainEntries);
  if (mainboard.length === 0) return null;
  return {
    id,
    name,
    format,
    folder: folderOf(v) ?? inheritedFolder,
    mainboard,
    sideboard: board(entries, 'side', DECK_LIBRARY_LIMITS.sideEntries),
  };
};

interface Candidate {
  readonly deck: unknown;
  readonly folder: string | null;
}

/** Deck candidates: a top-level array, `{ decks | data | items | results }` (one level of nesting), or folders. */
const candidatesOf = (raw: unknown, depth = 0): Candidate[] => {
  if (Array.isArray(raw)) return raw.map((deck) => ({ deck, folder: null }));
  if (!isDict(raw) || depth > 1) return [];
  const folders = first(raw, FOLDER_LIST_KEYS);
  const fromFolders = Array.isArray(folders)
    ? folders.flatMap((f) => {
        if (!isDict(f) || !Array.isArray(f.decks)) return [];
        const folder = label(f, DECK_LIBRARY_LIMITS.folder, true);
        return f.decks.map((deck: unknown) => ({ deck, folder }));
      })
    : [];
  const list = first(raw, LIST_KEYS);
  return [...fromFolders, ...(list === undefined ? [] : candidatesOf(list, depth + 1))];
};

/** Projects the client's deck-list response onto the allow-list. Never throws. */
export const projectDeckLibrary = (raw: unknown): ProjectedDeck[] => {
  try {
    const decks: ProjectedDeck[] = [];
    const ids = new Set<string>();
    for (const { deck, folder } of candidatesOf(raw)) {
      const projected = projectDeck(deck, folder);
      if (projected === null || ids.has(projected.id)) continue;
      ids.add(projected.id);
      decks.push(projected);
      if (decks.length === DECK_LIBRARY_LIMITS.decks) break;
    }
    return decks;
  } catch {
    return [];
  }
};

/** One entry of the viewer's deck list (no cards): enough to tell which saved decks are new or changed. */
export interface ProjectedDeckIndexEntry {
  readonly id: string;
  readonly name: string;
  readonly format: FormatName;
  readonly folder: string | null;
  /** Cards in the deck as the client counts them; null when not sent. */
  readonly cardCount: number | null;
}

const UUID = /^[0-9a-f-]{36}$/;

/**
 * Folder paths of the client's folder list (`[{ id, name, parentId }]`), "Parent / Child" as the
 * client shows them. Never throws.
 */
export const projectFolders = (raw: unknown): Map<string, string> => {
  const paths = new Map<string, string>();
  try {
    const list = Array.isArray(raw) ? raw : isDict(raw) && Array.isArray(raw.folders) ? raw.folders : [];
    const byId = new Map<string, { name: string; parent: string | null }>();
    for (const f of list.slice(0, 500)) {
      if (!isDict(f) || typeof f.id !== 'string') continue;
      const name = text(f.name, DECK_LIBRARY_LIMITS.folder, true);
      if (name) byId.set(f.id, { name, parent: typeof f.parentId === 'string' ? f.parentId : null });
    }
    for (const id of byId.keys()) {
      const parts: string[] = [];
      for (let at: string | null = id, depth = 0; at && depth < 8; depth++) {
        const f = byId.get(at);
        if (!f) break;
        parts.unshift(f.name);
        at = f.parent;
      }
      paths.set(id, parts.join(' / ').slice(0, DECK_LIBRARY_LIMITS.folder).trim());
    }
  } catch {
    // Nothing usable: decks keep no folder.
  }
  return paths;
};

/**
 * The client's deck-list response (`[{ id, name, format, formatId, cardCount, folderId }]`) on the
 * same allow-list as a deck, without cards. Only UUID ids (the tap builds same-origin URLs from them).
 */
export const projectDeckIndex = (
  raw: unknown,
  folders: ReadonlyMap<string, string> = new Map(),
): ProjectedDeckIndexEntry[] => {
  try {
    const out: ProjectedDeckIndexEntry[] = [];
    const ids = new Set<string>();
    for (const { deck } of candidatesOf(raw)) {
      if (!isDict(deck)) continue;
      const id = deckId(deck);
      const name = text(first(deck, NAME_KEYS), DECK_LIBRARY_LIMITS.name, true);
      if (id === null || !UUID.test(id) || name === null || ids.has(id)) continue;
      ids.add(id);
      const count = deck.cardCount;
      out.push({
        id,
        name,
        format:
          FORMAT_KEYS.map((key) => normalizeFormatName(label(deck[key], 40))).find((f) => f !== null) ??
          'other',
        folder: (typeof deck.folderId === 'string' ? folders.get(deck.folderId) : null) || folderOf(deck),
        cardCount:
          typeof count === 'number' && Number.isInteger(count) && count >= 0 && count <= 1000 ? count : null,
      });
      if (out.length === DECK_LIBRARY_LIMITS.decks) break;
    }
    return out;
  } catch {
    return [];
  }
};
