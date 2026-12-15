import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkSecurityHeaders, cspProblems, parseCsp, parseHeadersFile } from './headers';

const repoHeaders = readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../apps/web/public/_headers'),
  'utf8',
);

const CSP =
  "default-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
const base = (csp = CSP, extra = '') => `/*
  Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
  Content-Security-Policy: ${csp}
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
${extra}`;

describe('security headers', () => {
  it('the committed public/_headers passes every check', () => {
    expect(checkSecurityHeaders(repoHeaders)).toEqual([]);
  });

  it('parses rules, headers and detached headers', () => {
    const rules = parseHeadersFile('# c\n/admin\n  ! Content-Security-Policy\n  Cache-Control: no-store\n');
    expect(rules[0]?.path).toBe('/admin');
    expect(rules[0]?.detached.has('content-security-policy')).toBe(true);
    expect(rules[0]?.headers.get('cache-control')).toBe('no-store');
    expect(() => parseHeadersFile('  X-A: b')).toThrow(/outside of a path rule/);
    expect(() => parseHeadersFile('/*\n  nonsense')).toThrow(/malformed/);
    expect(parseCsp("default-src 'self'; ;img-src a b").get('img-src')).toEqual(['a', 'b']);
  });

  it('accepts a strict baseline and an /admin override that only adds one https origin', () => {
    const admin = `/admin\n  ! Content-Security-Policy\n  Content-Security-Policy: ${CSP.replace("connect-src 'self'", "connect-src 'self' https://ref.supabase.co")}\n`;
    expect(checkSecurityHeaders(base(CSP, admin))).toEqual([]);
  });

  it('reports every weakened header', () => {
    const weak = `/*
  Strict-Transport-Security: max-age=300
  Content-Security-Policy: default-src *; script-src 'self' 'unsafe-inline'; connect-src 'self' https://x.test
  Referrer-Policy: unsafe-url
  Permissions-Policy: camera=()
`;
    const problems = checkSecurityHeaders(weak);
    for (const expected of [
      'Strict-Transport-Security',
      'X-Content-Type-Options',
      'Referrer-Policy',
      'Permissions-Policy must disable microphone',
      'X-Frame-Options',
      "CSP object-src must include 'none'",
      'CSP default-src must not allow *',
      "CSP script-src must not allow 'unsafe-inline'",
      "connect-src must be 'self' only",
    ]) {
      expect(
        problems.some((p) => p.includes(expected)),
        expected,
      ).toBe(true);
    }
    expect(checkSecurityHeaders('/_astro/*\n  Cache-Control: x')).toEqual([
      '_headers: missing the site-wide "/*" rule',
    ]);
    expect(checkSecurityHeaders(base('').replace(/ {2}Content-Security-Policy: \n/, ''))).toContain(
      '/*: Content-Security-Policy missing',
    );
  });

  it('rejects overrides that keep the inherited CSP or open connect-src too wide', () => {
    const noDetach = `/admin\n  Content-Security-Policy: ${CSP}\n`;
    expect(checkSecurityHeaders(base(CSP, noDetach))).toEqual([
      '/admin: overrides the CSP without detaching the site one (! Content-Security-Policy)',
    ]);
    expect(
      cspProblems('/admin', CSP.replace("connect-src 'self'", "connect-src 'self' http://evil.test"), {
        allowConnectOrigins: true,
      }),
    ).toEqual(['/admin: CSP origin http://evil.test must be a single https origin']);
    expect(
      cspProblems('/x', CSP.replace("connect-src 'self'", "connect-src 'self' http://localhost:54321"), {
        allowConnectOrigins: true,
      }),
    ).toEqual([]);
  });

  it('form-action may add one https origin (release-update form, ADR-0027), never a scheme or wildcard', () => {
    const form = (value: string) => CSP.replace("form-action 'self'", `form-action 'self' ${value}`);
    expect(cspProblems('/*', form('https://ref.supabase.co'))).toEqual([]);
    expect(cspProblems('/*', form('https:'))).toEqual([
      '/*: CSP origin https: must be a single https origin',
    ]);
    expect(cspProblems('/*', form('*'))).toEqual(['/*: CSP origin * must be a single https origin']);
    expect(cspProblems('/*', CSP.replace("form-action 'self'", 'form-action https://x.test'))).toContain(
      "/*: CSP form-action must include 'self'",
    );
  });
});
