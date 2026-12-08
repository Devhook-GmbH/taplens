import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { adminHeadersRule, siteCsp, withConnectSrc } from './security-headers';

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
