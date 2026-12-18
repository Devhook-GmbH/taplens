import type { SitemapItem } from '@astrojs/sitemap';
import { describe, expect, it } from 'vitest';
import { withXDefault } from './sitemap';

const links = [
  { url: 'https://example.test/', lang: 'en-US' },
  { url: 'https://example.test/it', lang: 'it-IT' },
];

describe('sitemap x-default', () => {
  it('adds x-default pointing to the default-locale URL, without touching the shared links', () => {
    const item = { url: 'https://example.test/it', links } as SitemapItem;
    const out = withXDefault(item, 'en-US');
    expect(out.links).toEqual([...links, { url: 'https://example.test/', lang: 'x-default' }]);
    expect(links).toHaveLength(2);
  });

  it('leaves pages without alternates (or already complete) as they are', () => {
    const lone = { url: 'https://example.test/x' } as SitemapItem;
    expect(withXDefault(lone, 'en-US')).toBe(lone);
    const done = withXDefault({ url: 'https://example.test/', links } as SitemapItem, 'en-US');
    expect(withXDefault(done, 'en-US')).toBe(done);
  });
});
