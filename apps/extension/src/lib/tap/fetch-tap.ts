import { API_CONTRACT } from '@taplens/shared/endstep';
import { projectDeckLibrary } from '@taplens/shared/endstep/deck-library-projection';
import { projectMatchDetails } from '@taplens/shared/endstep/match-details-projection';
import { BRIDGE_SOURCE, BRIDGE_VERSION } from '@taplens/shared/endstep/protocol';

/** The slice of `window` the tap needs (a fake in tests). */
export interface FetchTapWindow {
  fetch: typeof fetch;
  postMessage(message: unknown, targetOrigin: string): void;
  readonly location: { readonly origin: string; readonly href: string };
}

type Route = 'match' | 'deck';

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
  return null;
};

/**
 * Passive, read-only tap on the game client's own API responses (ADR-0025), installed in the page's
 * MAIN world at document_start, next to the WebSocket tap.
 *
 * - The page's request goes out first, exactly as it asked (same arguments, same `this`); the tap
 *   never sends a request of its own and never reads request headers or bodies.
 * - Only GET responses of two same-origin routes are read: the match details (format + the viewer's
 *   own registered main deck) and one of the viewer's saved decks. A clone is read, so the page
 *   still gets an untouched body.
 * - Each response goes through a strict allow-list projection BEFORE the bridge; nothing else of it
 *   (participants, ratings, ids, the server's state fingerprint, tokens) ever leaves the page.
 * - Never throws into the page, never writes to the console, never delays the response.
 */
export const installFetchTap = (win: FetchTapWindow): void => {
  const native = win.fetch;
  if (typeof native !== 'function') return;

  const post = (payload: object) => {
    try {
      win.postMessage({ source: BRIDGE_SOURCE, version: BRIDGE_VERSION, ...payload }, win.location.origin);
    } catch {
      // A closed or navigating window: nothing to do.
    }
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
        } else {
          const decks = projectDeckLibrary([json]);
          if (decks.length > 0) post({ kind: 'deck-library', decks });
        }
      })
      .catch(() => undefined); // not JSON, aborted, body already used: nothing to read
  };

  win.fetch = function tappedFetch(this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    // biome-ignore lint/complexity/noArguments: forward exactly what the page passed.
    const pending = Reflect.apply(native, this, arguments) as Promise<Response>;
    try {
      const route = routeOf(input, init, win);
      if (route) pending.then((response) => read(route, response)).catch(() => undefined);
    } catch {
      // Unusual arguments (a URL we cannot parse): leave the request alone.
    }
    return pending;
  } as typeof fetch;
};
