import type { SitemapItem } from '@astrojs/sitemap';

/**
 * Adds the `x-default` alternate to a sitemap entry that has language alternates, pointing to the
 * default-locale URL: the same signal every page already carries in its <head> (layouts/Base.astro).
 * Returns a new item: @astrojs/sitemap shares one `links` array between the pages of a group.
 */
export const withXDefault = (item: SitemapItem, defaultLang: string): SitemapItem => {
  const fallback = item.links?.find((link) => link.lang === defaultLang);
  if (!item.links || !fallback || item.links.some((link) => link.lang === 'x-default')) return item;
  return { ...item, links: [...item.links, { url: fallback.url, lang: 'x-default' }] };
};
