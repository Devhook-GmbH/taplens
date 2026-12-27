import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { listFiles } from './fs-utils.ts';
import { parseCsp, parseHeadersFile } from './headers.ts';

/**
 * Browsers enforce the header CSP (`_headers`) and the per-page `<meta>` CSP together: an inline
 * script runs only if *both* allow it. Every executable inline script and every inline `<style>` of
 * every built page must therefore be allowed by its own meta and by the header rule that serves it,
 * or islands silently stop hydrating in production (`astro preview` ignores `_headers`).
 */
const sha256 = (content: string) =>
  `'sha256-${createHash('sha256').update(content, 'utf8').digest('base64')}'`;
const EXECUTABLE_TYPE = /^(?:module|text\/javascript|application\/javascript)$/i;
/** A tag name ends at HTML whitespace, "/" or ">": "</script >" closes a script, "</script-x>" does not. */
const INLINE_SCRIPT = /<script(?=[\t\n\f\r />])([^>]*)>([\s\S]*?)<\/script(?=[\t\n\f\r />])[^>]*>/gi;

const inlineHashes = (html: string) => ({
  script: [...html.matchAll(INLINE_SCRIPT)]
    .filter(([, attrs = '']) => {
      if (/\ssrc\s*=/i.test(attrs)) return false;
      const type = attrs.match(/\stype\s*=\s*"([^"]*)"/i)?.[1];
      return type === undefined || EXECUTABLE_TYPE.test(type);
    })
    .map(([, , content = '']) => sha256(content)),
  style: [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(([, content = '']) => sha256(content)),
});

/** URL path a Cloudflare Pages static file is served at (`it.html` → `/it`, `index.html` → `/`). */
const servedPath = (file: string) => `/${file.replace(/(?:^|\/)index\.html$/, '').replace(/\.html$/, '')}`;

/** The CSP the header file sends for a path: the most specific rule that sets one wins (detach). */
const headerCspFor = (headersText: string, urlPath: string): string | undefined => {
  const rules = parseHeadersFile(headersText);
  const matches = (pattern: string) =>
    pattern === urlPath || (pattern.endsWith('/*') && urlPath.startsWith(pattern.slice(0, -1)));
  const exact = rules.find((r) => r.path === urlPath && r.headers.has('content-security-policy'));
  return (
    exact ?? rules.find((r) => matches(r.path) && r.headers.has('content-security-policy'))
  )?.headers.get('content-security-policy');
};

const allows = (csp: string, directive: 'script-src' | 'style-src', hash: string) => {
  const d = parseCsp(csp);
  return (d.get(directive) ?? d.get('default-src') ?? []).includes(hash);
};

export const checkInlineCsp = (webDist: string): string[] => {
  const headersText = readFileSync(path.join(webDist, '_headers'), 'utf8');
  const problems: string[] = [];
  for (const file of listFiles(webDist).filter((f) => f.endsWith('.html'))) {
    const html = readFileSync(path.join(webDist, file), 'utf8');
    const urlPath = servedPath(file);
    const meta = html.match(/<meta\s+http-equiv="content-security-policy"\s+content="([^"]*)"/i)?.[1];
    const header = headerCspFor(headersText, urlPath);
    const hashes = inlineHashes(html);
    for (const [directive, list] of [
      ['script-src', hashes.script],
      ['style-src', hashes.style],
    ] as const) {
      for (const hash of new Set(list)) {
        const kind = directive === 'script-src' ? 'inline script' : 'inline style';
        if (meta !== undefined && !allows(meta, directive, hash))
          problems.push(`${urlPath}: ${kind} ${hash} is not allowed by the page's <meta> CSP`);
        if (header !== undefined && !allows(header, directive, hash))
          problems.push(`${urlPath}: ${kind} ${hash} is not allowed by the _headers CSP`);
      }
    }
  }
  return problems;
};
