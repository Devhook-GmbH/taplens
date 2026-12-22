import { describe, expect, it } from 'vitest';
import { CTA_PLACEMENTS, storeCampaignUrl, storeCtaAttributes } from './campaign';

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

describe('storeCtaAttributes', () => {
  const env = {
    PUBLIC_CHROME_WEB_STORE_URL: STORE,
    PUBLIC_FIREFOX_ADD_ONS_URL: 'https://addons.mozilla.org/addon/taplens',
    PUBLIC_SITE_URL: 'https://site.example',
  };

  it('links the Chrome Web Store and, once Firefox is live, carries the attributed AMO link too', () => {
    const attrs = storeCtaAttributes(env, 'pricing-free', 'fr', 'live');
    expect(new URL(attrs.href).origin).toBe('https://chromewebstore.google.com');
    const firefox = new URL(attrs['data-store-firefox'] ?? '');
    expect(`${firefox.origin}${firefox.pathname}`).toBe(env.PUBLIC_FIREFOX_ADD_ONS_URL);
    expect(firefox.searchParams.get('utm_campaign')).toBe('pricing-free');
    expect(firefox.searchParams.get('utm_content')).toBe('fr');
  });

  it('while Firefox is not live, renders the Chrome Web Store link alone', () => {
    expect(storeCtaAttributes(env, 'hero', 'en', 'soon')).toEqual({
      href: storeCampaignUrl(STORE, env.PUBLIC_SITE_URL, 'hero', 'en'),
    });
  });
});
