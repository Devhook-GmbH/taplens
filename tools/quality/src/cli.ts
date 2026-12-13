import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkFileBudgets, checkLandingWeight } from './budgets.ts';
import { listFiles } from './fs-utils.ts';
import { checkSecurityHeaders } from './headers.ts';
import { checkInlineCsp } from './inline-csp.ts';
import { checkInternalLinks } from './links.ts';

/**
 * `pnpm quality` — runs after `pnpm build` (web + extension for Chromium and Firefox).
 * The site origin only scopes "internal" links; it is read from the validated build env.
 */
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const webDist = path.join(repoRoot, 'apps/web/dist');
const siteOrigin = process.env.PUBLIC_SITE_URL;
if (!siteOrigin) {
  process.stderr.write('quality: PUBLIC_SITE_URL is required (same value used for the web build)\n');
  process.exit(2);
}

const sections: Array<[string, string[], string[]]> = [];
const budgets = checkFileBudgets(repoRoot);
sections.push(['Bundle budgets (gzip)', budgets.lines, budgets.problems]);
const landingPages = listFiles(webDist).filter(
  (f) => f.endsWith('.html') && !/^(?:admin|404)\.html$/.test(f),
);
const weight = checkLandingWeight(webDist, landingPages);
sections.push(['Landing initial JS (gzip)', [`${landingPages.length} pages checked`], weight.problems]);
const links = checkInternalLinks(webDist, siteOrigin);
sections.push(['Internal links & anchors', [`${landingPages.length + 2} pages crawled`], links]);
const headers = checkSecurityHeaders(readFileSync(path.join(webDist, '_headers'), 'utf8'));
sections.push([
  'Security headers (_headers)',
  ['HSTS · CSP · nosniff · Referrer · Permissions · framing'],
  headers,
]);

sections.push([
  'Inline scripts/styles vs CSP (meta + _headers)',
  ['every inline hash allowed by both policies'],
  checkInlineCsp(webDist),
]);

const out = (line: string) => process.stdout.write(`${line}\n`);
let failed = 0;
for (const [title, lines, problems] of sections) {
  out(`\n${problems.length === 0 ? '✔' : '✖'} ${title}`);
  for (const line of lines) out(`  ${line}`);
  for (const problem of problems) out(`  ✖ ${problem}`);
  failed += problems.length;
}
out(failed === 0 ? '\nAll quality gates passed.' : `\n${failed} problem(s).`);
process.exit(failed === 0 ? 0 : 1);
