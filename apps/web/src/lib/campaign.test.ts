import { describe, expect, it } from 'vitest';
import { CTA_PLACEMENTS, storeCampaignUrl } from './campaign';

const STORE = 'https://chromewebstore.google.com/detail/taplens/abcdefghijklmnopabcdefghijklmnop';

describe('storeCampaignUrl', () => {
  it('tags the store link with the site, the CTA and the language, and nothing else', () => {
    const url = new URL(storeCampaignUrl(STORE, 'https://site.example', 'hero', 'it'));
    expect(`${url.origin}${url.pathname}`).toBe(STORE);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      utm_source: 'site.example',
      utm_medium: 'landing',
      utm_campaign: 'hero',
      utm_content: 'it',
    });
  });

  it('keeps existing query parameters of the configured store URL (e.g. hl=)', () => {
    const url = new URL(storeCampaignUrl(`${STORE}?hl=de`, 'http://localhost:4321', 'header', 'de'));
    expect(url.searchParams.get('hl')).toBe('de');
    expect(url.searchParams.get('utm_source')).toBe('localhost');
  });

  it('gives each placement its own campaign, so CTAs can be compared', () => {
    const campaigns = CTA_PLACEMENTS.map((p) =>
      new URL(storeCampaignUrl(STORE, 'https://site.example', p, 'en')).searchParams.get('utm_campaign'),
    );
    expect(new Set(campaigns).size).toBe(CTA_PLACEMENTS.length);
  });
});
