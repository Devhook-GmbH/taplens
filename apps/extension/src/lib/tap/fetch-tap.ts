import { API_CONTRACT } from '@taplens/shared/endstep';
import {
  projectDeckIndex,
  projectDeckLibrary,
  projectFolders,
} from '@taplens/shared/endstep/deck-library-projection';
import { projectHistoryPage, projectLadders } from '@taplens/shared/endstep/history-projection';
import { projectMatchDetails } from '@taplens/shared/endstep/match-details-projection';
import { BRIDGE_SOURCE, BRIDGE_VERSION } from '@taplens/shared/endstep/protocol';

/** The slice of `window` the tap needs (a fake in tests). */
export interface FetchTapWindow {
  fetch: typeof fetch;
  postMessage(message: unknown, targetOrigin: string): void;
  addEventListener?(type: 'message', listener: (event: MessageEvent) => void): void;
  readonly location: { readonly origin: string; readonly href: string };
}

type Route = 'match' | 'deck' | 'deck-list' | 'folders' | 'history';

/** Most saved decks read after one request of the isolated script (MAX_DECK_READS). */
const MAX_READS = 60;
/** Pause between two reads: one request at a time, a few a second at most. */
const READ_GAP_MS = 250;

/** GET on one of the client's own routes, same origin only (API_CONTRACT); null otherwise. */
const routeOf = (
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  win: FetchTapWindow,
): Route | null => {
  const request = typeof Request !== 'undefined' && input instanceof Request ? input : null;
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  if (method !== 'GET') return null;
  const url = new URL(request ? request.url : String(input), win.location.href);
  if (url.origin !== win.location.origin) return null;
  if (API_CONTRACT.matchDetailsPath.test(url.pathname)) return 'match';
  if (API_CONTRACT.deckPath.test(url.pathname)) return 'deck';
  if (API_CONTRACT.deckListPath.test(url.pathname)) return 'deck-list';
  if (API_CONTRACT.foldersPath.test(url.pathname)) return 'folders';
  if (API_CONTRACT.historyPath.test(url.pathname)) return 'history';
  return null;
};

type Dict = Record<string, unknown>;
const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The viewer's own deck selected to play (ADR-0030): a same-origin request other than GET (seat,
 * queue, quick-play) whose small JSON body names it, outside deck and folder management. Only the
 * id is taken, checked against the id shape; the body is never kept or sent anywhere. null otherwise.
 */
const selectedDeck = (
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  win: FetchTapWindow,
): string | null => {
  const body = init?.body;
  const key = API_CONTRACT.selectedDeckKey;
  if (typeof body !== 'string' || body.length > API_CONTRACT.selectionMaxBody || !body.includes(`"${key}"`))
    return null;
  if ((init?.method ?? 'GET').toUpperCase() === 'GET') return null;
  const request = typeof Request !== 'undefined' && input instanceof Request ? input : null;
  const url = new URL(request ? request.url : String(input), win.location.href);
  if (url.origin !== win.location.origin || API_CONTRACT.deckManagementPath.test(url.pathname)) return null;
  const json: unknown = JSON.parse(body);
  const id = isDict(json) ? json[key] : null;
  return typeof id === 'string' && API_CONTRACT.deckId.test(id) ? id : null;
};

/**
 * Read-only tap on the game client's own API (ADR-0025, ADR-0026), installed in the page's MAIN
 * world at document_start, next to the WebSocket tap.
 *
 * - Passive: the page's request goes out first, exactly as it asked (same arguments, same `this`);
 *   request headers are never read, and of a body only the id of the deck the viewer selects to
 *   play (`selectedDeck`, ADR-0030). Only GET responses of same-origin routes are read,
 *   from a clone: match details (format + the viewer's own registered main deck), one saved deck,
 *   the deck list (no cards) and the folder names.
 * - The player's match history (ADR-0063): the client's own pages, and the next ones when the
 *   isolated script asks during an import — the client's last history request again with the
 *   cursor, its options handed back to the page's fetch untouched.
 * - Its only requests of its own (ADR-0026): when the isolated script asks for them, the viewer's
 *   own saved decks that are new or changed since the last visit, GET, same origin, one at a time,
 *   at most MAX_READS per request, with the browser's cookies only — no header of the page, no
 *   token is ever read, copied or added. The first refusal (401/403), rate limit (429) or server
 *   error stops every read until the page is loaded again.
 * - Each response goes through a strict allow-list projection BEFORE the bridge; nothing else of it
 *   (participants, ratings, owners, the server's state fingerprint, tokens) ever leaves the page.
 * - Never throws into the page, never writes to the console, never delays the page's responses.
 */
export const installFetchTap = (
  win: FetchTapWindow,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): void => {
  const native = win.fetch;
  if (typeof native !== 'function') return;
  let folders = new Map<string, string>();
  let lastList: unknown = null;
  let stopped = false;
  let reading = false;
  /**
   * The client's last request for the player's history (ADR-0063): the next page is that very
   * request again with the cursor, its options passed back to the page's own fetch, never read.
   */
  let history: { url: string; init: RequestInit | undefined } | null = null;

  const post = (payload: object) => {
    try {
      win.postMessage({ source: BRIDGE_SOURCE, version: BRIDGE_VERSION, ...payload }, win.location.origin);
    } catch {
      // A closed or navigating window: nothing to do.
    }
  };

  /** A saved deck's response, with its folder path when only the folder's id is in it. */
  const postDeck = (json: unknown) => {
    const withFolder =
      isDict(json) && typeof json.folderId === 'string' && folders.has(json.folderId)
        ? { ...json, folder: folders.get(json.folderId) }
        : json;
    const decks = projectDeckLibrary([withFolder]);
    if (decks.length > 0) post({ kind: 'deck-library', decks });
  };

  const postIndex = () => {
    const decks = projectDeckIndex(lastList, folders);
    if (decks.length > 0) post({ kind: 'deck-index', decks });
  };

  const read = (route: Route, response: Response) => {
    if (!response.ok) return;
    response
      .clone()
      .json()
      .then((json: unknown) => {
        if (route === 'match') {
          const messages = projectMatchDetails(json);
          if (messages.length > 0) post({ kind: 'messages', messages });
        } else if (route === 'history') {
          const page = projectHistoryPage(json);
          if (page) post({ kind: 'history-page', rows: page.rows, next: page.next });
        } else if (route === 'deck') postDeck(json);
        else if (route === 'deck-list') {
          lastList = json;
          postIndex();
        } else {
          folders = projectFolders(json);
          if (lastList !== null) postIndex(); // folder names arrived after the list
        }
      })
      .catch(() => undefined); // not JSON, aborted, body already used: nothing to read
  };

  /** Reads the requested saved decks one by one (see above); stops for good at the first refusal. */
  const readDecks = async (ids: readonly string[]) => {
    if (reading || stopped) return;
    reading = true;
    try {
      for (const id of ids.slice(0, MAX_READS)) {
        if (stopped) break;
        const response = await Reflect.apply(native, win, [
          API_CONTRACT.deckUrl(id),
          { method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' } },
        ]).catch(() => null);
        if (!response?.ok) {
          stopped = true; // signed out, refused, rate-limited or down: the client is left alone
          break;
        }
        postDeck(await response.json().catch(() => null));
        await wait(READ_GAP_MS);
      }
    } finally {
      reading = false;
    }
  };

  /**
   * The player's own ladder standing (ADR-0063): one read at a time, GET, same origin, cookies only,
   * for the username the isolated script names (its own); only the numbers go back.
   */
  let rating = false;
  const readRating = async (username: string) => {
    if (rating || stopped || username.length === 0 || username.length > 64) return;
    rating = true;
    try {
      const response = await Reflect.apply(native, win, [
        API_CONTRACT.rankedPlayersUrl(username),
        { method: 'GET', credentials: 'same-origin', headers: { Accept: 'application/json' } },
      ]).catch(() => null);
      if (!response?.ok) return;
      const ladders = projectLadders(await response.json().catch(() => null));
      if (ladders.length > 0) post({ kind: 'ladders', ladders });
    } finally {
      rating = false;
    }
  };

  /** The next page of the player's history, as the client itself would ask for it (ADR-0063). */
  const readHistory = (cursor: string) => {
    if (!history || cursor.length === 0 || cursor.length > 200) return;
    const url = new URL(history.url);
    url.searchParams.set(API_CONTRACT.historyCursorParam, cursor);
    const init = history.init ? { ...history.init, signal: null } : undefined;
    const pending = Reflect.apply(native, win, init ? [url.href, init] : [url.href]) as Promise<Response>;
    pending.then((response) => read('history', response)).catch(() => undefined);
  };

  win.addEventListener?.('message', (event: MessageEvent) => {
    try {
      const data: unknown = event.data;
      if (
        event.source === (win as unknown) &&
        isDict(data) &&
        data.source === BRIDGE_SOURCE &&
        data.version === BRIDGE_VERSION &&
        data.kind === 'history-next' &&
        typeof data.cursor === 'string'
      ) {
        readHistory(data.cursor);
        return;
      }
      if (
        event.source === (win as unknown) &&
        isDict(data) &&
        data.source === BRIDGE_SOURCE &&
        data.version === BRIDGE_VERSION &&
        data.kind === 'read-rating' &&
        typeof data.username === 'string'
      ) {
        void readRating(data.username);
        return;
      }
      if (
        event.source !== (win as unknown) ||
        !isDict(data) ||
        data.source !== BRIDGE_SOURCE ||
        data.version !== BRIDGE_VERSION ||
        data.kind !== 'read-decks' ||
        !Array.isArray(data.ids)
      )
        return;
      const ids = data.ids.filter(
        (id): id is string => typeof id === 'string' && API_CONTRACT.deckId.test(id),
      );
      if (ids.length > 0) void readDecks(ids);
    } catch {
      // Not ours.
    }
  });

  win.fetch = function tappedFetch(this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    // biome-ignore lint/complexity/noArguments: forward exactly what the page passed.
    const pending = Reflect.apply(native, this, arguments) as Promise<Response>;
    try {
      const route = routeOf(input, init, win);
      if (route === 'history') {
        const request = typeof Request !== 'undefined' && input instanceof Request ? input : null;
        history = { url: new URL(request ? request.url : String(input), win.location.href).href, init };
      }
      if (route) pending.then((response) => read(route, response)).catch(() => undefined);
      else {
        const id = selectedDeck(input, init, win);
        if (id) post({ kind: 'deck-selected', id });
      }
    } catch {
      // Unusual arguments (a URL or body we cannot parse): leave the request alone.
    }
    return pending;
  } as typeof fetch;
};
