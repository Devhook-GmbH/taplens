/**
 * Cross-origin access to the metagame catalogue (`/meta/*`, ADR-0019): the extension's background
 * reads it from another origin. Production serves these from `public/_headers` (Cloudflare Pages; a
 * test keeps the two identical); `astro dev` adds them with `metaCorsMiddleware`, so a local
 * extension build pointed at the dev server behaves like production. (`astro preview` drops user
 * Vite plugins: it serves no cross-origin headers, and nothing reads it cross-origin.)
 */
export const META_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Expose-Headers': 'ETag',
  'Cross-Origin-Resource-Policy': 'cross-origin',
} as const;

interface Request {
  readonly method?: string;
  readonly url?: string;
}
interface Response {
  statusCode: number;
  setHeader(name: string, value: string): unknown;
  end(): unknown;
}

/** Connect middleware for the Vite dev server: CORS on `/meta/*`, 204 to a preflight. */
export const metaCorsMiddleware = (req: Request, res: Response, next: () => void): void => {
  if (!req.url?.startsWith('/meta/')) {
    next();
    return;
  }
  for (const [name, value] of Object.entries(META_CORS_HEADERS)) res.setHeader(name, value);
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  next();
};

/** Vite plugin applying `metaCorsMiddleware` to `astro dev`. */
export const metaCorsPlugin = () => ({
  name: 'taplens:meta-cors',
  configureServer(server: { middlewares: { use(handler: typeof metaCorsMiddleware): unknown } }) {
    server.middlewares.use(metaCorsMiddleware);
  },
});
