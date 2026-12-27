import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { listFiles } from './fs-utils.ts';

/**
 * Internal link & anchor checker for the static site: every same-site href (pages, assets,
 * hreflang/canonical alternates) must resolve to a built file, and every `#fragment` to an id on
 * the target page. External links are out of scope (no network in CI).
 */

const ENTITIES: Readonly<Record<string, string>> = {
  '&amp;': '&',
  '&#x27;': "'",
  '&#39;': "'",
  '&quot;': '"',
};
/** One pass, so "&amp;quot;" stays the literal text "&quot;" (CodeQL js/double-escaping). */
const decodeEntities = (value: string) =>
  value.replace(/&(?:amp|#x27|#39|quot);/g, (entity) => ENTITIES[entity] ?? entity);

export const extractHrefs = (html: string): string[] => {
  const hrefs: string[] = [];
  for (const [, tag = '', attrs = ''] of html.matchAll(/<(a|link)\s([^>]*)>/gi)) {
    // <link> only for navigational relations (canonical, hreflang alternates, llms brief).
    if (tag.toLowerCase() === 'link' && !/\brel="(?:canonical|alternate)"/i.test(attrs)) continue;
    const href = attrs.match(/\bhref="([^"]*)"/i)?.[1];
    if (href !== undefined) hrefs.push(decodeEntities(href));
  }
  return hrefs;
};

export const extractIds = (html: string): Set<string> =>
  new Set([...html.matchAll(/\s(?:id|name)="([^"]+)"/g)].map((m) => decodeEntities(m[1] ?? '')));

/** Built file for a URL path (`/` → index.html, `/de` → de.html, `/de/privacy` → de/privacy.html). */
export const resolveBuiltFile = (distDir: string, urlPath: string): string | null => {
  const clean = decodeURIComponent(urlPath.replace(/\/+$/, '')) || '/';
  const candidates =
    clean === '/'
      ? ['index.html']
      : [clean.slice(1), `${clean.slice(1)}.html`, `${clean.slice(1)}/index.html`];
  return candidates.find((c) => statSync(path.join(distDir, c), { throwIfNoEntry: false })?.isFile()) ?? null;
};

/** Source paths of Cloudflare `_redirects` rules (they are valid link targets). */
export const redirectSources = (distDir: string): Set<string> => {
  const file = path.join(distDir, '_redirects');
  if (!existsSync(file)) return new Set();
  return new Set(
    readFileSync(file, 'utf8')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => l.split(/\s+/)[0] ?? ''),
  );
};

export const checkInternalLinks = (distDir: string, siteOrigin: string): string[] => {
  const problems: string[] = [];
  const pages = listFiles(distDir).filter((f) => f.endsWith('.html'));
  const idsCache = new Map<string, Set<string>>();
  const idsOf = (file: string) => {
    let ids = idsCache.get(file);
    if (!ids) {
      ids = extractIds(readFileSync(path.join(distDir, file), 'utf8'));
      idsCache.set(file, ids);
    }
    return ids;
  };
  const redirects = redirectSources(distDir);
  const origin = new URL(siteOrigin).origin;

  for (const page of pages) {
    const html = readFileSync(path.join(distDir, page), 'utf8');
    const pageUrl = new URL(`/${page.replace(/(?:index)?\.html$/, '')}`, origin);
    for (const href of extractHrefs(html)) {
      if (/^(?:mailto:|tel:|data:|javascript:)/i.test(href)) continue;
      let url: URL;
      try {
        url = new URL(href, pageUrl);
      } catch {
        problems.push(`${page}: malformed href "${href}"`);
        continue;
      }
      if (url.origin !== origin) continue;
      const target =
        url.pathname === pageUrl.pathname && href.startsWith('#')
          ? page
          : resolveBuiltFile(distDir, url.pathname);
      if (!target) {
        if (!redirects.has(url.pathname)) problems.push(`${page}: broken link ${url.pathname}`);
        continue;
      }
      const fragment = decodeURIComponent(url.hash.slice(1));
      if (fragment && target.endsWith('.html') && !idsOf(target).has(fragment)) {
        problems.push(`${page}: missing anchor #${fragment} on ${target}`);
      }
    }
  }
  return problems;
};
