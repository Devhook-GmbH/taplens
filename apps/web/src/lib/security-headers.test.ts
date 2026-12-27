import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  adminHeadersRule,
  completeMetaCsp,
  inlineScriptHashes,
  mergeHashes,
  metaCspHashes,
  sha256Source,
  siteCsp,
  withConnectSrc,
  withFormAction,
  withInlineHashes,
  withSiteFormAction,
  withSiteInlineHashes,
} from './security-headers';

const headers = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8');

describe('admin security headers', () => {
  it('reads the site-wide CSP from public/_headers', () => {
    expect(siteCsp(headers)).toMatch(/^default-src 'self';.*connect-src 'self';/);
  });

  it('fails the build when the site CSP is missing', () => {
    expect(() => siteCsp('/*\n  X-Frame-Options: DENY\n')).toThrow(/no site-wide/);
  });

  it('only widens connect-src, keeping every other directive', () => {
    const csp = siteCsp(headers);
    const admin = withConnectSrc(csp, 'https://ref.supabase.co');
    expect(admin).toContain("connect-src 'self' https://ref.supabase.co");
    expect(admin.replace("connect-src 'self' https://ref.supabase.co", "connect-src 'self'")).toBe(
      csp.replace(/;\s*$/, ''),
    );
    expect(withConnectSrc("default-src 'self'", 'https://x.test')).toBe(
      "default-src 'self'; connect-src 'self' https://x.test",
    );
  });

  it('emits a /admin rule that detaches the inherited CSP and uses the origin only', () => {
    const rule = adminHeadersRule(headers, 'https://ref.supabase.co/some/path?x=1');
    expect(rule).toContain('\n/admin\n  ! Content-Security-Policy\n  Content-Security-Policy: ');
    expect(rule).toContain("connect-src 'self' https://ref.supabase.co;");
    expect(rule).not.toContain('/some/path');
    expect(rule).toContain('Cache-Control: no-store');
    expect(rule).toContain('X-Robots-Tag: noindex, nofollow');
  });
});

describe('release-update signup: form-action (ADR-0027)', () => {
  it('lets every page submit a form to the Supabase origin only; connect-src stays first-party', () => {
    const finished = withSiteFormAction(headers, 'https://ref.supabase.co/functions/v1/updates');
    const csp = siteCsp(finished);
    expect(csp).toContain("form-action 'self' https://ref.supabase.co");
    expect(csp).toContain("connect-src 'self';");
    expect(csp.replace("form-action 'self' https://ref.supabase.co", "form-action 'self'")).toBe(
      siteCsp(headers).replace(/;\s*$/, ''),
    );
    expect(withFormAction("default-src 'self'", 'https://x.test')).toBe(
      "default-src 'self'; form-action 'self' https://x.test",
    );
  });

  it('/admin inherits it: its CSP still differs from the site one in connect-src alone', () => {
    const finished = withSiteFormAction(headers, 'https://ref.supabase.co');
    const admin = adminHeadersRule(finished, 'https://ref.supabase.co').match(
      /Content-Security-Policy: (.+)/,
    )?.[1];
    expect(admin).toContain("form-action 'self' https://ref.supabase.co");
    expect(admin?.replace("connect-src 'self' https://ref.supabase.co", "connect-src 'self'")).toBe(
      siteCsp(finished).replace(/;\s*$/, ''),
    );
  });
});

describe('inline hashes shared by the <meta> and the header CSP', () => {
  const page = (meta: string, body: string) =>
    `<html><head><meta http-equiv="content-security-policy" content="${meta}">${body}</head></html>`;
  const redirect = 'location.replace("/it")';
  const island = 'customElements.define("astro-island",class{})';

  it('hashes inline scripts exactly as browsers do, skipping JSON-LD and external scripts', () => {
    expect(sha256Source('alert(1)')).toBe("'sha256-bhHHL3z2vDgxUt0W3dWQOrprscmda2Y5pLsLg4GF+pI='");
    const html = `<script>${redirect}</script><script type="application/ld+json">{}</script><script src="/a.js"></script><script type="module">${island}</script>`;
    expect(inlineScriptHashes(html)).toEqual([sha256Source(redirect), sha256Source(island)]);
  });

  it('ends a script where browsers do: "</script >" and "</SCRIPT x>" too (CodeQL js/bad-tag-filter)', () => {
    const html = `<script>${redirect}</script ><SCRIPT>${island}</SCRIPT x>`;
    expect(inlineScriptHashes(html)).toEqual([sha256Source(redirect), sha256Source(island)]);
  });

  it('does not end a script at "</script-x>" nor read "<script-x>" as a script', () => {
    const literal = 'const t = "</script-custom>"; location.replace("/it")';
    const html = `<script>${literal}</script><script-card>x</script-card><script\ttype="module">${island}</script\n>`;
    expect(inlineScriptHashes(html)).toEqual([sha256Source(literal), sha256Source(island)]);
  });

  it('completes a meta CSP with the inline scripts Astro did not hash (is:inline set:html)', () => {
    const astroHash = sha256Source(island);
    const html = page(
      `script-src 'self' ${astroHash}; style-src 'self' 'sha256-s';`,
      `<script>${redirect}</script><script>${island}</script>`,
    );
    const { html: done, hashes } = completeMetaCsp(html);
    expect(hashes.script).toEqual([astroHash, sha256Source(redirect)]);
    expect(hashes.style).toEqual(["'sha256-s'"]);
    expect(metaCspHashes(done).script).toContain(sha256Source(redirect));
    expect(done).toContain("style-src 'self' 'sha256-s';\">");
    // Idempotent, and pages without a meta CSP are untouched.
    expect(completeMetaCsp(done).html).toBe(done);
    expect(completeMetaCsp('<p>x</p>')).toEqual({ html: '<p>x</p>', hashes: { script: [], style: [] } });
  });

  it('merges page hashes into the site-wide header CSP without unsafe-inline', () => {
    const hashes = mergeHashes([
      { script: ["'sha256-b'", "'sha256-a'"], style: ["'sha256-s'"] },
      { script: ["'sha256-a'"], style: [] },
    ]);
    expect(hashes).toEqual({ script: ["'sha256-a'", "'sha256-b'"], style: ["'sha256-s'"] });
    const csp = siteCsp(withSiteInlineHashes(headers, hashes));
    expect(csp).toMatch(
      /^default-src 'self'; script-src 'self' 'sha256-a' 'sha256-b'; style-src 'self' 'sha256-s'; /,
    );
    expect(csp).not.toContain('unsafe-inline');
    // Existing directives are replaced in place, and /admin inherits the hashes.
    expect(withInlineHashes("default-src 'self'; script-src 'self' 'x'", hashes)).toBe(
      "default-src 'self'; script-src 'self' 'sha256-a' 'sha256-b'; style-src 'self' 'sha256-s'",
    );
    expect(adminHeadersRule(withSiteInlineHashes(headers, hashes), 'https://ref.supabase.co')).toContain(
      "script-src 'self' 'sha256-a' 'sha256-b'",
    );
  });
});

describe('directive matching', () => {
  it('matches directive names case-insensitively and never by prefix', () => {
    expect(withFormAction("default-src 'self'; FORM-ACTION 'none'", 'https://x.test')).toBe(
      "default-src 'self'; form-action 'self' https://x.test",
    );
    expect(
      withInlineHashes("Default-Src 'self'; script-src-elem 'self'", { script: ["'sha256-a'"], style: [] }),
    ).toBe("Default-Src 'self'; script-src 'self' 'sha256-a'; style-src 'self'; script-src-elem 'self'");
  });
});

describe('social preview image', () => {
  it('/og.png is readable cross-origin (link previews), keeping every other site-wide header', () => {
    const rule = headers.match(/^\/og\.png\n(?: {2}.*\n?)*/m)?.[0].trimEnd();
    expect(rule).toBe(
      '/og.png\n  ! Cross-Origin-Resource-Policy\n  Cross-Origin-Resource-Policy: cross-origin\n  Cache-Control: public, max-age=86400',
    );
  });
});
