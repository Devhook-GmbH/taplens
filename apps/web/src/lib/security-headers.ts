/**
 * Cloudflare Pages `_headers` for the admin dashboard, generated at build time from the site-wide
 * policy in public/_headers (single source of truth) plus the configured Supabase origin.
 *
 * Landing pages keep `connect-src 'self'` (no third-party requests). Only /admin may additionally
 * reach the Supabase project (Auth + admin-api Edge Function): its rule detaches the inherited CSP
 * (`! Content-Security-Policy`) and sets a copy that differs in connect-src alone.
 */

const CSP_LINE = /^\s*Content-Security-Policy:\s*(.+)$/im;

/** The site-wide CSP declared in the `/*` rule of a `_headers` file. */
export const siteCsp = (headersFile: string): string => {
  const csp = headersFile.match(CSP_LINE)?.[1]?.trim();
  if (!csp) throw new Error('_headers: no site-wide Content-Security-Policy found');
  return csp;
};

/** Replaces the connect-src directive (or adds one) with `'self'` + the given origin. */
export const withConnectSrc = (csp: string, origin: string): string => {
  const directives = csp
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean);
  const next = `connect-src 'self' ${origin}`;
  const index = directives.findIndex((d) => /^connect-src(\s|$)/i.test(d));
  if (index === -1) directives.push(next);
  else directives[index] = next;
  return directives.join('; ');
};

/** The `_headers` rule appended to the build output for /admin. */
export const adminHeadersRule = (headersFile: string, supabaseUrl: string): string => {
  const origin = new URL(supabaseUrl).origin;
  return [
    '',
    '# Generated at build time by astro.config.ts (taplens:admin-headers) — do not edit dist/_headers.',
    '/admin',
    '  ! Content-Security-Policy',
    `  Content-Security-Policy: ${withConnectSrc(siteCsp(headersFile), origin)}`,
    '  Cache-Control: no-store',
    '  X-Robots-Tag: noindex, nofollow',
    '',
  ].join('\n');
};
