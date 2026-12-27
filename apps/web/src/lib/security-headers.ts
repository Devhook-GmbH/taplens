/**
 * Cloudflare Pages `_headers`, finished at build time from the site-wide policy in public/_headers
 * (single source of truth):
 *
 * 1. Inline hashes. Astro (`security.csp`) puts the hashes of its inline scripts/styles (island
 *    bootstrap, locale redirect) in a per-page `<meta>` CSP. A browser enforces *every* policy it
 *    receives, so the header's `default-src 'self'` alone would block those inline scripts even
 *    though the meta allows them: islands never hydrate. The header therefore carries the same
 *    hashes (`script-src` / `style-src`), collected from the built HTML.
 *    Astro does not hash `is:inline set:html` scripts (the locale redirect), so each page's meta is
 *    first completed with the hashes of the inline scripts it really contains.
 * 2. /admin. Landing pages keep `connect-src 'self'` (no third-party requests). Only /admin may
 *    additionally reach the Supabase project (Auth + admin-api Edge Function): its rule detaches the
 *    inherited CSP (`! Content-Security-Policy`) and sets a copy that differs in connect-src alone.
 */

import { createHash } from 'node:crypto';

const CSP_LINE = /^\s*Content-Security-Policy:\s*(.+)$/im;

/** The site-wide CSP declared in the `/*` rule of a `_headers` file. */
export const siteCsp = (headersFile: string): string => {
  const csp = headersFile.match(CSP_LINE)?.[1]?.trim();
  if (!csp) throw new Error('_headers: no site-wide Content-Security-Policy found');
  return csp;
};

/**
 * Whether a CSP directive (`name value…`) is the named one. Compares the name token: directive names
 * are case-insensitive, and no regex is built from a variable (ReDoS-safe, Semgrep
 * detect-non-literal-regexp).
 */
const isDirective = (directive: string, name: string): boolean =>
  directive.split(/\s+/, 1)[0]?.toLowerCase() === name.toLowerCase();

/** Replaces a directive (or adds one) with `'self'` + the given origin. */
const withSelfAnd = (csp: string, name: string, origin: string): string => {
  const directives = csp
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean);
  const next = `${name} 'self' ${origin}`;
  const index = directives.findIndex((d) => isDirective(d, name));
  if (index === -1) directives.push(next);
  else directives[index] = next;
  return directives.join('; ');
};

/** Replaces the connect-src directive (or adds one) with `'self'` + the given origin. */
export const withConnectSrc = (csp: string, origin: string): string =>
  withSelfAnd(csp, 'connect-src', origin);

/** Replaces the form-action directive (or adds one) with `'self'` + the given origin. */
export const withFormAction = (csp: string, origin: string): string =>
  withSelfAnd(csp, 'form-action', origin);

/**
 * 3. Release-update signup (ADR-0027). Every page may *submit a form* to the Supabase project's
 *    `updates` function (the footer form, a plain HTML POST the user sends): form-action gains that
 *    single origin. connect-src stays 'self': no page makes a background request.
 */
export const withSiteFormAction = (headersFile: string, supabaseUrl: string): string => {
  const csp = siteCsp(headersFile);
  const origin = new URL(supabaseUrl).origin;
  return headersFile.replace(CSP_LINE, (line) => line.replace(csp, withFormAction(csp, origin)));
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

/** CSP directive values that are inline-content hashes. */
const HASH_SOURCE = /^'sha(?:256|384|512)-[A-Za-z0-9+/]+={0,2}'$/;

export interface InlineHashes {
  readonly script: readonly string[];
  readonly style: readonly string[];
}

const directiveValues = (csp: string, name: string): string[] =>
  csp
    .split(';')
    .map((d) => d.trim().split(/\s+/))
    .find(([directive]) => directive?.toLowerCase() === name)
    ?.slice(1) ?? [];

const META_CSP = /(<meta\s+http-equiv="content-security-policy"\s+content=")([^"]*)(")/i;

/** Hashes of the `<meta http-equiv="content-security-policy">` of one built HTML page. */
export const metaCspHashes = (html: string): InlineHashes => {
  const meta = html.match(META_CSP)?.[2] ?? '';
  const hashes = (name: string) => directiveValues(meta, name).filter((v) => HASH_SOURCE.test(v));
  return { script: hashes('script-src'), style: hashes('style-src') };
};

/** Union of the inline hashes of many pages, de-duplicated and sorted (stable output). */
export const mergeHashes = (all: readonly InlineHashes[]): InlineHashes => {
  const union = (pick: (h: InlineHashes) => readonly string[]) => [...new Set(all.flatMap(pick))].sort();
  return { script: union((h) => h.script), style: union((h) => h.style) };
};

/** Sets `script-src` / `style-src` to `'self'` + the given hashes (never 'unsafe-inline'). */
export const withInlineHashes = (csp: string, hashes: InlineHashes): string => {
  let directives = csp
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean);
  // Missing directives go right after default-src, so the policy reads from general to specific.
  let insertAt = directives.findIndex((d) => isDirective(d, 'default-src')) + 1;
  for (const [name, values] of [
    ['script-src', hashes.script],
    ['style-src', hashes.style],
  ] as const) {
    const next = [name, "'self'", ...values].join(' ');
    const index = directives.findIndex((d) => isDirective(d, name));
    if (index === -1) {
      directives = [...directives.slice(0, insertAt), next, ...directives.slice(insertAt)];
      insertAt += 1;
    } else {
      directives[index] = next;
      insertAt = index + 1;
    }
  }
  return directives.join('; ');
};

/** The `_headers` file with its site-wide CSP replaced by one that carries the inline hashes. */
export const withSiteInlineHashes = (headersFile: string, hashes: InlineHashes): string => {
  const csp = siteCsp(headersFile);
  return headersFile.replace(CSP_LINE, (line) => line.replace(csp, withInlineHashes(csp, hashes)));
};

/** CSP source for inline content, as browsers compute it (exact text between the tags). */
export const sha256Source = (content: string): string =>
  `'sha256-${createHash('sha256').update(content, 'utf8').digest('base64')}'`;

/**
 * Browsers also end a script at "</script >" or "</SCRIPT x>" (CodeQL js/bad-tag-filter), but a tag
 * name runs until HTML whitespace, "/" or ">": "</script-x>" does not end it, "<script-x>" is no script.
 */
const INLINE_SCRIPT = /<script(?=[\t\n\f\r />])([^>]*)>([\s\S]*?)<\/script(?=[\t\n\f\r />])[^>]*>/gi;
const EXECUTABLE_TYPE = /^(?:module|text\/javascript|application\/javascript)$/i;

/** Hashes of the executable inline scripts of a page (JSON-LD and external scripts are skipped). */
export const inlineScriptHashes = (html: string): string[] =>
  [...html.matchAll(INLINE_SCRIPT)]
    .filter(([, attrs = '']) => {
      if (/\ssrc\s*=/i.test(attrs)) return false;
      const type = attrs.match(/\stype\s*=\s*"([^"]*)"/i)?.[1];
      return type === undefined || EXECUTABLE_TYPE.test(type);
    })
    .map(([, , content = '']) => sha256Source(content));

/**
 * Adds to a page's meta `script-src` the hashes of inline scripts it contains but does not allow,
 * and returns the completed page with its inline hashes. Pages without a meta CSP are left as is.
 */
export const completeMetaCsp = (html: string): { html: string; hashes: InlineHashes } => {
  const meta = html.match(META_CSP)?.[2];
  if (meta === undefined) return { html, hashes: { script: [], style: [] } };
  const current = metaCspHashes(html);
  const missing = [...new Set(inlineScriptHashes(html))].filter((h) => !current.script.includes(h));
  if (missing.length === 0) return { html, hashes: current };
  const completed = withInlineHashes(meta, { script: [...current.script, ...missing], style: current.style });
  // Keep a trailing ';' if Astro wrote one, so only the script-src values change.
  const next = html.replace(
    META_CSP,
    (_, open, __, close) => `${open}${completed}${meta.trim().endsWith(';') ? ';' : ''}${close}`,
  );
  return { html: next, hashes: metaCspHashes(next) };
};
