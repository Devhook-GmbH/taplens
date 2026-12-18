import { describe, expect, it } from 'vitest';
import { sitePageUrl } from './site-links';

describe('sitePageUrl', () => {
  it('serves English from the root and every other language under its prefix', () => {
    expect(sitePageUrl('https://site.example', 'en', '/support')).toBe('https://site.example/support');
    expect(sitePageUrl('https://site.example', 'it', '/support')).toBe('https://site.example/it/support');
    expect(sitePageUrl('https://site.example', 'fr', '/privacy')).toBe('https://site.example/fr/privacy');
  });

  it('never points the support link at anything but the configured site (regression: 0.4.0)', () => {
    const url = new URL(sitePageUrl('http://localhost:4321', 'de', '/support'));
    expect(url.origin).toBe('http://localhost:4321');
    expect(url.pathname).toBe('/de/support');
  });
});
