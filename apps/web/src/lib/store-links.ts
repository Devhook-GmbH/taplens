import { storeForUserAgent } from './store-choice';

/**
 * Progressive enhancement of the store CTAs (`a[data-store-firefox]`, see campaign.ts ›
 * storeCtaAttributes): the static HTML points at the Chrome Web Store; in Firefox the same link is
 * pointed at its Firefox Add-ons listing, with the same campaign attribution. No request, no storage.
 */
export const pointStoreLinksAtBrowser = (root: ParentNode, userAgent: string): void => {
  if (storeForUserAgent(userAgent) !== 'firefox') return;
  for (const link of root.querySelectorAll<HTMLAnchorElement>('a[data-store-firefox]')) {
    const firefoxHref = link.dataset.storeFirefox;
    if (firefoxHref) link.href = firefoxHref;
  }
};
