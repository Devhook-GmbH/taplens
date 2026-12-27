import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { checkInlineCsp } from './inline-csp';
import { fixtureDir } from './test-utils';

const sha = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;
const SCRIPT = 'location.replace("/it")';
const STYLE = 'p{color:red}';
const page = (meta: string) =>
  `<html><head><meta http-equiv="content-security-policy" content="${meta}"><script>${SCRIPT}</script><script type="application/ld+json">{"a":1}</script><style>${STYLE}</style></head></html>`;
const headers = (csp: string, admin = '') => `/*\n  Content-Security-Policy: ${csp}\n${admin}`;
const full = `script-src 'self' ${sha(SCRIPT)}; style-src 'self' ${sha(STYLE)}`;

describe('inline CSP coverage (meta + header both enforced)', () => {
  it('accepts pages whose inline content both policies allow', () => {
    const dir = fixtureDir({
      'index.html': page(full),
      'it.html': page(full),
      _headers: headers(`default-src 'self'; ${full}`),
    });
    expect(checkInlineCsp(dir)).toEqual([]);
  });

  it('flags a header CSP that only falls back to default-src (the production hydration bug)', () => {
    const dir = fixtureDir({ 'it.html': page(full), _headers: headers("default-src 'self'") });
    expect(checkInlineCsp(dir)).toEqual([
      `/it: inline script ${sha(SCRIPT)} is not allowed by the _headers CSP`,
      `/it: inline style ${sha(STYLE)} is not allowed by the _headers CSP`,
    ]);
  });

  it('flags inline scripts missing from the page meta (is:inline set:html is not hashed by Astro)', () => {
    const dir = fixtureDir({
      'index.html': page(`script-src 'self'; style-src 'self' ${sha(STYLE)}`),
      _headers: headers(`default-src 'self'; ${full}`),
    });
    expect(checkInlineCsp(dir)).toEqual([
      `/: inline script ${sha(SCRIPT)} is not allowed by the page's <meta> CSP`,
    ]);
  });

  it('uses the rule that serves the page: an /admin rule replaces the site CSP', () => {
    const dir = fixtureDir({
      'admin.html': page(full),
      _headers: headers(
        `default-src 'self'; ${full}`,
        "/admin\n  ! Content-Security-Policy\n  Content-Security-Policy: default-src 'self'\n",
      ),
    });
    expect(checkInlineCsp(dir)).toHaveLength(2);
  });

  it('reads end tags as browsers do: "</script >" and "</SCRIPT>" close the script (CodeQL js/bad-tag-filter)', () => {
    const other = 'location.replace("/de")';
    const dir = fixtureDir({
      'index.html': `<meta http-equiv="content-security-policy" content="script-src 'self'"><script>${SCRIPT}</script ><SCRIPT>${other}</SCRIPT>`,
      _headers: headers(`default-src 'self'; ${full}`),
    });
    expect(checkInlineCsp(dir)).toEqual([
      `/: inline script ${sha(SCRIPT)} is not allowed by the page's <meta> CSP`,
      `/: inline script ${sha(other)} is not allowed by the page's <meta> CSP`,
      `/: inline script ${sha(other)} is not allowed by the _headers CSP`,
    ]);
  });

  it('does not end a script at "</script-x>" inside a string (the hash covers the whole body)', () => {
    const literal = 'const t = "</script-custom>"; location.replace("/it")';
    const dir = fixtureDir({
      'index.html': `<meta http-equiv="content-security-policy" content="script-src 'self' ${sha(literal)}"><script>${literal}</script><script-card>x</script-card>`,
      _headers: headers(`default-src 'self'; script-src 'self' ${sha(literal)}`),
    });
    expect(checkInlineCsp(dir)).toEqual([]);
  });
});
