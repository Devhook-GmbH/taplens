import type { WebEnv } from '@taplens/shared/env';
import type { Locale } from '../i18n';
import { type Availability, FIREFOX_ADDON } from './availability';

/**
 * Every store CTA of the landing, as its `data-cta` attribute names it: the three "add to browser"
 * buttons (Chrome Web Store, or Firefox Add-ons in Firefox) and the two named store links under the
 * hero button, shown once Firefox is live.
 */
export const CTA_PLACEMENTS = ['header', 'hero', 'pricing-free', 'hero-chrome', 'hero-firefox'] as const;
export type CtaPlacement = (typeof CTA_PLACEMENTS)[number];

/**
 * The store listing URL with campaign attribution (ADR-0044): which CTA, in which language, brought
 * the install. Built into the static HTML: no script, no cookie, no request to anyone but the store,
 * and nothing about the visitor. The Chrome Web Store reports utm_source / utm_medium /
 * utm_campaign in its developer dashboard; utm_content carries the language for stores that read it.
 * The source is our own site's host, from configuration (PUBLIC_SITE_URL), never a literal.
 */
export const storeCampaignUrl = (
  storeUrl: string,
  siteUrl: string,
  placement: CtaPlacement,
  locale: Locale,
): string => {
  const url = new URL(storeUrl);
  url.searchParams.set('utm_source', new URL(siteUrl).hostname);
  url.searchParams.set('utm_medium', 'landing');
  url.searchParams.set('utm_campaign', placement);
  url.searchParams.set('utm_content', locale);
  return url.toString();
};

/**
 * Attributes of an "add to browser" button: `href` is the Chrome Web Store (works without script and
 * in every Chromium browser); once Firefox is live, `data-store-firefox` carries the Firefox Add-ons
 * listing, which lib/store-links.ts swaps in for Firefox visitors. Both carry the same attribution.
 */
export const storeCtaAttributes = (
  env: Pick<WebEnv, 'PUBLIC_CHROME_WEB_STORE_URL' | 'PUBLIC_FIREFOX_ADD_ONS_URL' | 'PUBLIC_SITE_URL'>,
  placement: CtaPlacement,
  locale: Locale,
  firefox: Availability = FIREFOX_ADDON,
): { href: string; 'data-store-firefox'?: string } => {
  const href = storeCampaignUrl(env.PUBLIC_CHROME_WEB_STORE_URL, env.PUBLIC_SITE_URL, placement, locale);
  return firefox === 'live'
    ? {
        href,
        'data-store-firefox': storeCampaignUrl(
          env.PUBLIC_FIREFOX_ADD_ONS_URL,
          env.PUBLIC_SITE_URL,
          placement,
          locale,
        ),
      }
    : { href };
};
