import { LOCALES } from '@taplens/shared/i18n';
import { describe, expect, it } from 'vitest';
import { de } from '../i18n/de';
import { en } from '../i18n/en';
import { es } from '../i18n/es';
import { fr } from '../i18n/fr';
import { it as itDict } from '../i18n/it';
import {
  FAQ_BROWSERS,
  FEATURE_AVAILABILITY,
  FIREFOX_ADDON,
  FREE_PLAN_AVAILABILITY,
  supportedPlatforms,
  withSupportedBrowsers,
} from './availability';

const raw = { en, it: itDict, de, es, fr };

describe('Firefox release switch (store doc B6)', () => {
  it('is live: Firefox is on AMO, so the site names it (0.6.0 public since 2026-12-22)', () => {
    expect(FIREFOX_ADDON).toBe('live');
    expect(supportedPlatforms()).toMatch(/Firefox 142\+/);
    expect(supportedPlatforms('soon')).not.toMatch(/Firefox/);
  });

  /** "Coming soon" in each language, as the browser copy says it. */
  const SOON = /\b(soon|in arrivo|bald|pronto|bientôt)\b/;

  it.each(LOCALES)(
    '%s: while soon, Firefox is named only as coming soon; Safari is never claimed',
    (locale) => {
      const dict = raw[locale];
      const shown = withSupportedBrowsers(dict, 'soon');
      expect(shown).toBe(dict);
      expect(shown.meta.description).not.toMatch(/Firefox/); // the search snippet names installable browsers only
      for (const text of [shown.hero.trust[2], shown.faq.items[FAQ_BROWSERS]?.a]) {
        expect(text).toMatch(/Chrome.*Edge.*Brave/);
        expect(text).toMatch(/Firefox/);
        expect(text).toMatch(SOON);
      }
      expect(shown.faq.items[FAQ_BROWSERS]?.a).toMatch(/Safari/);
    },
  );

  it.each(LOCALES)(
    '%s: once live, exactly the three browser mentions name Firefox as available',
    (locale) => {
      const dict = raw[locale];
      const shown = withSupportedBrowsers(dict, 'live');
      // The replaced strings are the browser ones (they named Brave), and now name Firefox without "soon".
      for (const [before, after] of [
        [dict.meta.description, shown.meta.description],
        [dict.hero.trust[2], shown.hero.trust[2]],
        [dict.faq.items[FAQ_BROWSERS]?.a, shown.faq.items[FAQ_BROWSERS]?.a],
      ]) {
        expect(before).toMatch(/Brave/);
        expect(before).not.toBe(after);
        expect(after).toMatch(/Brave/);
        expect(after).toMatch(/Firefox/);
        expect(after).not.toMatch(SOON);
      }
      expect(shown.faq.items[FAQ_BROWSERS]?.a).toMatch(/Safari/); // still not supported, still said
      // Everything else stays as written.
      expect(shown.hero.trust.slice(0, 2)).toEqual(dict.hero.trust.slice(0, 2));
      expect(shown.faq.items.filter((_, i) => i !== FAQ_BROWSERS)).toEqual(
        dict.faq.items.filter((_, i) => i !== FAQ_BROWSERS),
      );
      expect({ ...shown, meta: dict.meta, hero: dict.hero, faq: dict.faq }).toEqual(dict);
      expect(supportedPlatforms('live')).toMatch(/Firefox 142\+/);
    },
  );
});

describe('feature release switches (0.5.0 is the public Chrome Web Store version)', () => {
  it('every feature in the grid is shipped: no "Coming soon" badge on it', () => {
    expect(FEATURE_AVAILABILITY.every((a) => a === 'live')).toBe(true);
  });

  it('the plan marks only the optional account + cloud sync as coming soon (flag off, ADR-0013)', () => {
    const soon = en.pricing.free.items.filter((_, i) => FREE_PLAN_AVAILABILITY[i] !== 'live');
    expect(soon).toEqual(['Optional free account with cloud sync']);
  });

  it.each(LOCALES)('%s: the browser FAQ is the one the Firefox switch rewrites', (locale) => {
    expect(raw[locale].faq.items[FAQ_BROWSERS]?.a).toMatch(/Chrome.*Edge.*Brave/);
  });
});
