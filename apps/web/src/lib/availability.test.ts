import { LOCALES } from '@taplens/shared/i18n';
import { describe, expect, it } from 'vitest';
import { de } from '../i18n/de';
import { en } from '../i18n/en';
import { es } from '../i18n/es';
import { fr } from '../i18n/fr';
import { it as itDict } from '../i18n/it';
import { FIREFOX_ADDON, supportedPlatforms, withSupportedBrowsers } from './availability';

const raw = { en, it: itDict, de, es, fr };

describe('Firefox release switch (store doc B6)', () => {
  it('ships off: Firefox is named only once the add-on is live on AMO', () => {
    expect(FIREFOX_ADDON).toBe('soon');
    expect(supportedPlatforms()).not.toMatch(/Firefox/);
  });

  it.each(LOCALES)('%s: while soon the copy is untouched (Chromium browsers only)', (locale) => {
    const dict = raw[locale];
    const shown = withSupportedBrowsers(dict, 'soon');
    expect(shown).toBe(dict);
    expect(JSON.stringify([shown.meta.description, shown.hero.trust, shown.faq.items[1]])).not.toMatch(
      /Firefox/,
    );
  });

  it.each(LOCALES)('%s: once live, exactly the three browser mentions name Firefox', (locale) => {
    const dict = raw[locale];
    const shown = withSupportedBrowsers(dict, 'live');
    // The replaced strings are the browser ones (they named Brave), and now name Firefox too.
    for (const [before, after] of [
      [dict.meta.description, shown.meta.description],
      [dict.hero.trust[2], shown.hero.trust[2]],
      [dict.faq.items[1]?.a, shown.faq.items[1]?.a],
    ]) {
      expect(before).toMatch(/Brave/);
      expect(before).not.toMatch(/Firefox/);
      expect(after).toMatch(/Brave/);
      expect(after).toMatch(/Firefox/);
    }
    // Everything else stays as written.
    expect(shown.hero.trust.slice(0, 2)).toEqual(dict.hero.trust.slice(0, 2));
    expect(shown.faq.items.filter((_, i) => i !== 1)).toEqual(dict.faq.items.filter((_, i) => i !== 1));
    expect({ ...shown, meta: dict.meta, hero: dict.hero, faq: dict.faq }).toEqual(dict);
    expect(supportedPlatforms('live')).toMatch(/Firefox 140\+/);
  });
});
