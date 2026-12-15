/**
 * Validates Cloudflare Pages `_headers` (the generated one in dist/, which includes /admin).
 * Baseline for every response (`/*`): HSTS ≥ 1 year with includeSubDomains, strict CSP, nosniff,
 * a privacy-preserving Referrer-Policy, a Permissions-Policy that disables powerful features, and
 * framing denied. Rules that replace the CSP must detach the inherited one and stay as strict.
 */

export interface HeaderRule {
  readonly path: string;
  readonly headers: ReadonlyMap<string, string>;
  readonly detached: ReadonlySet<string>;
}

export const parseHeadersFile = (text: string): HeaderRule[] => {
  const rules: Array<{ path: string; headers: Map<string, string>; detached: Set<string> }> = [];
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      rules.push({ path: line.trim(), headers: new Map(), detached: new Set() });
      continue;
    }
    const rule = rules.at(-1);
    if (!rule) throw new Error(`_headers: header outside of a path rule: "${line.trim()}"`);
    const entry = line.trim();
    if (entry.startsWith('!')) {
      rule.detached.add(entry.slice(1).trim().toLowerCase());
      continue;
    }
    const colon = entry.indexOf(':');
    if (colon <= 0) throw new Error(`_headers: malformed header line "${entry}"`);
    rule.headers.set(entry.slice(0, colon).trim().toLowerCase(), entry.slice(colon + 1).trim());
  }
  return rules;
};

export const parseCsp = (csp: string): Map<string, string[]> =>
  new Map(
    csp
      .split(';')
      .map((d) => d.trim().split(/\s+/))
      .filter((parts) => parts[0])
      .map(([name = '', ...values]) => [name.toLowerCase(), values]),
  );

const REFERRER_POLICIES = new Set([
  'no-referrer',
  'same-origin',
  'strict-origin',
  'strict-origin-when-cross-origin',
]);
const DISABLED_FEATURES = ['camera', 'microphone', 'geolocation', 'payment', 'usb'];
const ONE_YEAR = 31_536_000;

export const cspProblems = (
  where: string,
  csp: string,
  opts: { allowConnectOrigins?: boolean } = {},
): string[] => {
  const problems: string[] = [];
  const d = parseCsp(csp);
  const expect = (name: string, values: string[]) => {
    const actual = d.get(name);
    if (!actual || values.some((v) => !actual.includes(v)))
      problems.push(`${where}: CSP ${name} must include ${values.join(' ')}`);
  };
  expect('default-src', ["'self'"]);
  expect('object-src', ["'none'"]);
  expect('base-uri', ["'self'"]);
  expect('frame-ancestors', ["'none'"]);
  expect('form-action', ["'self'"]);
  for (const name of ['default-src', 'script-src', 'style-src', 'connect-src']) {
    const values = d.get(name) ?? [];
    for (const bad of ["'unsafe-inline'", "'unsafe-eval'", '*', 'http:', 'https:', 'data:']) {
      if (values.includes(bad) && !(name === 'style-src' && bad === 'data:')) {
        problems.push(`${where}: CSP ${name} must not allow ${bad}`);
      }
    }
  }
  const connect = d.get('connect-src') ?? [];
  const extra = connect.filter((v) => v !== "'self'");
  if (!opts.allowConnectOrigins && extra.length > 0) {
    problems.push(`${where}: CSP connect-src must be 'self' only (found ${extra.join(' ')})`);
  }
  // form-action may add single origins too (the release-update form posts to the Supabase project,
  // ADR-0027): never a scheme or wildcard.
  const formExtra = (d.get('form-action') ?? []).filter((v) => v !== "'self'");
  for (const origin of [...extra, ...formExtra]) {
    const ok =
      /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin) ||
      /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin);
    if (!ok) problems.push(`${where}: CSP origin ${origin} must be a single https origin`);
  }
  return problems;
};

export const checkSecurityHeaders = (text: string): string[] => {
  const rules = parseHeadersFile(text);
  const problems: string[] = [];
  const all = rules.find((r) => r.path === '/*');
  if (!all) return ['_headers: missing the site-wide "/*" rule'];
  const h = (name: string) => all.headers.get(name);

  const hsts = h('strict-transport-security') ?? '';
  const maxAge = Number(hsts.match(/max-age=(\d+)/)?.[1] ?? 0);
  if (maxAge < ONE_YEAR || !/includeSubDomains/i.test(hsts)) {
    problems.push('/*: Strict-Transport-Security needs max-age ≥ 1 year and includeSubDomains');
  }
  if (h('x-content-type-options')?.toLowerCase() !== 'nosniff')
    problems.push('/*: X-Content-Type-Options must be nosniff');
  if (!REFERRER_POLICIES.has(h('referrer-policy')?.toLowerCase() ?? '')) {
    problems.push('/*: Referrer-Policy must not leak full URLs cross-origin');
  }
  const permissions = h('permissions-policy') ?? '';
  for (const feature of DISABLED_FEATURES) {
    if (!new RegExp(`(?:^|,)\\s*${feature}=\\(\\)`).test(permissions)) {
      problems.push(`/*: Permissions-Policy must disable ${feature}`);
    }
  }
  if (h('x-frame-options')?.toUpperCase() !== 'DENY') problems.push('/*: X-Frame-Options must be DENY');
  const csp = h('content-security-policy');
  if (!csp) problems.push('/*: Content-Security-Policy missing');
  else problems.push(...cspProblems('/*', csp));

  for (const rule of rules.filter((r) => r !== all)) {
    const ruleCsp = rule.headers.get('content-security-policy');
    if (!ruleCsp) continue;
    if (!rule.detached.has('content-security-policy')) {
      problems.push(
        `${rule.path}: overrides the CSP without detaching the site one (! Content-Security-Policy)`,
      );
    }
    problems.push(...cspProblems(rule.path, ruleCsp, { allowConnectOrigins: true }));
  }
  return problems;
};
