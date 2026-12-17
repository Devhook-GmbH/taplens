// HTTP/CORS helpers shared by the Edge Functions (the `_` prefix keeps this folder from being
// deployed as a function). One implementation, unit-tested in http.test.ts.

/** Comma-separated origin allow-list from a Function secret; blanks are ignored. */
export const parseOrigins = (raw: string | undefined): ReadonlySet<string> =>
  new Set(
    (raw ?? '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  );

/**
 * Allow-list entry for every Firefox install. Firefox gives each install of an add-on its own random
 * internal UUID (`moz-extension://<uuid>`), so no exact origin can be listed for it. The Origin check
 * is a browser CORS gate, not authentication (anyone can send any Origin from outside a browser):
 * abuse is bounded by validation, body size and the database quota (ADR-0044), never by the origin.
 */
export const FIREFOX_EXTENSION_ORIGINS = 'moz-extension://*';
const FIREFOX_EXTENSION_ORIGIN =
  /^moz-extension:\/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The request's Origin when it is allow-listed, otherwise null (never reflects an unknown origin). */
export const allowedOrigin = (req: Request, origins: ReadonlySet<string>): string | null => {
  const origin = req.headers.get('origin');
  if (origin === null) return null;
  // The wildcard entry is a pattern, never an origin to echo (a client can send it verbatim).
  if (origin !== FIREFOX_EXTENSION_ORIGINS && origins.has(origin)) return origin;
  return origins.has(FIREFOX_EXTENSION_ORIGINS) && FIREFOX_EXTENSION_ORIGIN.test(origin) ? origin : null;
};

/**
 * A browser tab that opens an ingest URL (GET/HEAD, e.g. the "report form" link of extension builds
 * up to 0.4.0, which pointed at the ingest function) is sent to the landing's support page instead
 * of a JSON error. Null for every other request, or when the site URL is not configured.
 */
export const supportRedirect = (req: Request, siteUrl: string | undefined): Response | null => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return null;
  if (!siteUrl || !URL.canParse(siteUrl)) return null;
  const site = new URL(siteUrl);
  if (site.protocol !== 'https:' && site.protocol !== 'http:') return null;
  const target = new URL('/support', site);
  // The landing redirects unprefixed URLs to the visitor's language on its own (locale-redirect.ts).
  return new Response(null, {
    status: 303,
    headers: { location: target.toString(), 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' },
  });
};

/** PostgREST maps a `raise … using errcode = 'PT429'` to this code: the database ingest quota (ADR-0044). */
export const QUOTA_EXCEEDED_CODE = 'PT429';

export interface JsonResponderOptions {
  /** Value of access-control-allow-headers for preflight requests. */
  readonly allowHeaders: string;
  /** Adds cache-control: no-store (responses carrying personal or admin data). */
  readonly noStore?: boolean;
}

export type JsonResponder = (status: number, body: unknown, origin: string | null) => Response;

/**
 * Builds the JSON responder of a function. A null body is sent as no body at all: the Fetch spec
 * forbids a body on 204/205/304, and `new Response("null", { status: 204 })` throws, which turned
 * every allowed CORS preflight into a 500.
 */
export const jsonResponder =
  ({ allowHeaders, noStore = false }: JsonResponderOptions): JsonResponder =>
  (status, body, origin) =>
    new Response(body === null ? null : JSON.stringify(body), {
      status,
      headers: {
        'content-type': 'application/json',
        ...(noStore ? { 'cache-control': 'no-store' } : {}),
        'access-control-allow-origin': origin ?? 'null',
        'access-control-allow-methods': 'POST, OPTIONS',
        'access-control-allow-headers': allowHeaders,
        vary: 'origin',
      },
    });
