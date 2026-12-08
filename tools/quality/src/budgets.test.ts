import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  checkFileBudgets,
  checkLandingWeight,
  FILE_BUDGETS,
  type FileBudget,
  initialScripts,
} from './budgets';
import { gzipSize, kb, listFiles } from './fs-utils';
import { fixtureDir } from './test-utils';

const budget = (overrides: Partial<FileBudget> = {}): FileBudget => ({
  label: 'js',
  root: 'out',
  include: /\.js$/,
  maxFile: 1024,
  maxTotal: 2048,
  ...overrides,
});

describe('bundle budgets', () => {
  it('passes small files and reports totals', () => {
    const root = fixtureDir({
      'out/a.js': 'console.log(1)',
      'out/nested/b.js': 'x'.repeat(5000),
      'out/c.css': 'a{}',
    });
    expect(listFiles(`${root}/out`)).toEqual(['a.js', 'c.css', 'nested/b.js']);
    const result = checkFileBudgets(root, [budget()]);
    expect(result.problems).toEqual([]);
    expect(result.lines[0]).toMatch(/^js: 2 files, /);
  });

  it('flags a file and a total over budget (gzip, incompressible content)', () => {
    const root = fixtureDir({ 'out/big.js': randomBytes(3000), 'out/small.js': randomBytes(300) });
    const { problems } = checkFileBudgets(root, [budget()]);
    expect(problems.some((p) => p.startsWith('js: big.js is'))).toBe(true);
    expect(problems.some((p) => p.startsWith('js: total'))).toBe(true);
  });

  it('fails when the build output is missing or empty', () => {
    const root = fixtureDir({ 'out/readme.txt': 'x' });
    expect(checkFileBudgets(root, [budget({ root: 'missing' })]).problems).toEqual([
      'js: build output missing (missing)',
    ]);
    expect(checkFileBudgets(root, [budget()]).problems).toEqual(['js: no files matched in out']);
  });

  it('covers web and both extension targets', () => {
    const labels = FILE_BUDGETS.map((b) => b.label).join(' | ');
    for (const part of ['web JS', 'web CSS', 'chrome-mv3 JS', 'firefox-mv3 JS', 'firefox-mv3 CSS']) {
      expect(labels).toContain(part);
    }
    expect(kb(1536)).toBe('1.5 KB');
    expect(gzipSize('aaaa')).toBeGreaterThan(0);
  });

  it('measures the initial JS of a page from scripts and island URLs', () => {
    const html =
      '<script type="module" src="/_astro/page.js"></script><astro-island component-url="/_astro/Demo.js" renderer-url="/_astro/client.js"></astro-island><script src="/_astro/page.js"></script>';
    expect(initialScripts(html)).toEqual(['/_astro/Demo.js', '/_astro/client.js', '/_astro/page.js']);
    const dist = fixtureDir({
      'index.html': html,
      '_astro/page.js': 'a',
      '_astro/Demo.js': 'b',
      '_astro/client.js': randomBytes(4000),
    });
    expect(checkLandingWeight(dist, ['index.html'], 10_000).problems).toEqual([]);
    expect(checkLandingWeight(dist, ['index.html'], 1000).problems[0]).toMatch(/^index\.html: initial JS/);
  });
});
