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

/** The request's Origin when it is allow-listed, otherwise null (never reflects an unknown origin). */
export const allowedOrigin = (req: Request, origins: ReadonlySet<string>): string | null => {
  const origin = req.headers.get('origin');
  return origin !== null && origins.has(origin) ? origin : null;
};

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
