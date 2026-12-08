import { LOCALES } from '@taplens/shared/i18n';
import { assertCompleteTranslations } from '@taplens/shared/i18n/schema';
import { describe, expect, it } from 'vitest';
import { adminStrings } from '../admin/i18n';
import { defaultLocale, dictionaries, htmlLang, localePath, locales, t, unlocalizedPath } from './index';

describe('landing i18n', () => {
  it('ships the five supported languages with English as the unprefixed default', () => {
    expect(locales).toEqual(LOCALES);
    expect(defaultLocale).toBe('en');
    expect(localePath('en')).toBe('/');
    expect(localePath('en', '/privacy')).toBe('/privacy');
    expect(localePath('it')).toBe('/it');
    expect(localePath('de', '/cookie')).toBe('/de/cookie');
    for (const locale of locales) expect(htmlLang[locale]).toMatch(/^[a-z]{2}-[A-Z]{2}$/);
  });

  it('strips the locale prefix from a path', () => {
    expect(unlocalizedPath('/fr')).toBe('/');
    expect(unlocalizedPath('/es/privacy')).toBe('/privacy');
    expect(unlocalizedPath('/privacy')).toBe('/privacy');
    expect(unlocalizedPath('/en/privacy')).toBe('/en/privacy');
    expect(unlocalizedPath('')).toBe('/');
  });

  it('has no missing key, placeholder or empty string in any language (landing + admin)', () => {
    expect(() => assertCompleteTranslations('web', dictionaries)).not.toThrow();
    expect(() => assertCompleteTranslations('admin', adminStrings)).not.toThrow();
  });

  it('keeps every language visibly translated (not a copy of English)', () => {
    for (const locale of locales.filter((l) => l !== 'en')) {
      expect(t(locale).hero.lede).not.toBe(t('en').hero.lede);
      expect(t(locale).legal.reviewNote).not.toBe(t('en').legal.reviewNote);
    }
  });
});
