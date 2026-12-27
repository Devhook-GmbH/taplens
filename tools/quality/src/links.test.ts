import { describe, expect, it } from 'vitest';
import { checkInternalLinks, extractHrefs, extractIds, redirectSources, resolveBuiltFile } from './links';
import { fixtureDir } from './test-utils';

const site = 'https://example.test';

describe('internal links', () => {
  it('extracts anchors and navigational <link>s only', () => {
    const html =
      '<link rel="stylesheet" href="/a.css"><link rel="canonical" href="https://example.test/de"><link rel="alternate" hreflang="it" href="/it"><a class="x" href="/privacy?x=1&amp;y=2#top">p</a>';
    expect(extractHrefs(html)).toEqual(['https://example.test/de', '/it', '/privacy?x=1&y=2#top']);
    expect([...extractIds('<h2 id="faq"></h2><a name="top"></a>')]).toEqual(['faq', 'top']);
  });

  it('decodes each entity once: an escaped entity stays literal (CodeQL js/double-escaping)', () => {
    expect(extractHrefs('<a href="/q?a=&amp;quot;&amp;#39;&quot;">x</a>')).toEqual(['/q?a=&quot;&#39;"']);
    expect([...extractIds('<h2 id="a&amp;amp;b&#x27;"></h2>')]).toEqual(["a&amp;b'"]);
  });

  it('resolves pretty URLs to built files', () => {
    const dist = fixtureDir({ 'index.html': '', 'de.html': '', 'de/privacy.html': '', 'llms.txt': '' });
    expect(resolveBuiltFile(dist, '/')).toBe('index.html');
    expect(resolveBuiltFile(dist, '/de')).toBe('de.html');
    expect(resolveBuiltFile(dist, '/de/privacy/')).toBe('de/privacy.html');
    expect(resolveBuiltFile(dist, '/llms.txt')).toBe('llms.txt');
    expect(resolveBuiltFile(dist, '/nope')).toBeNull();
  });

  it('accepts a consistent site and reports broken pages and anchors', () => {
    const ok = fixtureDir({
      'index.html':
        '<a href="#features">f</a><a href="/de">de</a><a href="https://example.test/de#faq">faq</a><a href="mailto:a@b.c">m</a><a href="https://other.example/x">ext</a><a href="/en">legacy</a><h2 id="features"></h2>',
      'de.html': '<h2 id="faq"></h2><a href="/">home</a>',
      _redirects: '# moved\n/en / 301\n',
    });
    expect(checkInternalLinks(ok, site)).toEqual([]);
    expect([...redirectSources(ok)]).toEqual(['/en']);

    const broken = fixtureDir({
      'index.html':
        '<a href="/missing">x</a><a href="#nowhere">y</a><a href="/de#gone">z</a><a href="http://[::1">bad</a>',
      'de.html': '',
    });
    expect(checkInternalLinks(broken, site).sort()).toEqual(
      [
        'index.html: broken link /missing',
        'index.html: missing anchor #nowhere on index.html',
        'index.html: missing anchor #gone on de.html',
        'index.html: malformed href "http://[::1"',
      ].sort(),
    );
  });
});
