import type { Locale } from '../i18n';

/** Every store CTA of the landing, as its `data-cta` attribute names it. */
export const CTA_PLACEMENTS = ['header', 'hero', 'pricing-free'] as const;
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
