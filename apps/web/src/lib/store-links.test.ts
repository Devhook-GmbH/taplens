// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { storeForUserAgent } from './store-choice';
import { pointStoreLinksAtBrowser } from './store-links';

const UA = {
  firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0',
  firefoxWindows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0',
  librewolf: 'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0 LibreWolf/146.0-1',
  chrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
  safari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
  firefoxIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/146.0 Mobile/15E148 Safari/605.1.15',
};

describe('storeForUserAgent', () => {
  it.each([UA.firefox, UA.firefoxWindows, UA.librewolf])(
    'Gecko browsers install from Firefox Add-ons: %s',
    (ua) => {
      expect(storeForUserAgent(ua)).toBe('firefox');
    },
  );

  it.each([UA.chrome, UA.edge, UA.safari, UA.firefoxIos, ''])(
    'everything else falls back to the Chrome Web Store: %s',
    (ua) => {
      expect(storeForUserAgent(ua)).toBe('chrome');
    },
  );
});

describe('pointStoreLinksAtBrowser', () => {
  const CHROME = 'https://chromewebstore.google.com/detail/x?utm_campaign=hero';
  const FIREFOX = 'https://addons.mozilla.org/addon/x?utm_campaign=hero';
  const page = () => {
    document.body.innerHTML = `
      <a id="cta" href="${CHROME}" data-store-firefox="${FIREFOX}">Add</a>
      <a id="named" href="${CHROME}">Chrome Web Store</a>
      <a id="empty" href="${CHROME}" data-store-firefox="">Add</a>`;
    const href = (id: string) => document.getElementById(id)?.getAttribute('href');
    return href;
  };

  it('in Firefox, points the add-to-browser links at Firefox Add-ons and leaves named links alone', () => {
    const href = page();
    pointStoreLinksAtBrowser(document, UA.firefox);
    expect(href('cta')).toBe(FIREFOX);
    expect(href('named')).toBe(CHROME);
    expect(href('empty')).toBe(CHROME);
  });

  it('elsewhere, keeps the server-rendered Chrome Web Store links', () => {
    const href = page();
    pointStoreLinksAtBrowser(document, UA.chrome);
    expect(href('cta')).toBe(CHROME);
  });
});
