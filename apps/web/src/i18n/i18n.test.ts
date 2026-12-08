import { describe, expect, it } from 'vitest';
import { defaultLocale, htmlLang, localePath, locales, t } from './index';

describe('i18n', () => {
  it('serves the default locale without prefix and others with it', () => {
    expect(defaultLocale).toBe('it');
    expect(localePath('it')).toBe('/');
    expect(localePath('it', '/privacy')).toBe('/privacy');
    expect(localePath('en')).toBe('/en');
    expect(localePath('en', '/')).toBe('/en');
    expect(localePath('en', '/privacy')).toBe('/en/privacy');
  });

  it('has complete, structurally identical dictionaries for every locale', () => {
    const shape = (value: unknown): unknown =>
      Array.isArray(value)
        ? value.map(shape)
        : value && typeof value === 'object'
          ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v)]))
          : typeof value;
    const [first, ...rest] = locales.map((locale) => shape(t(locale)));
    for (const other of rest) expect(other).toEqual(first);
    for (const locale of locales) expect(htmlLang[locale]).toMatch(/^[a-z]{2}-[A-Z]{2}$/);
  });

  it('never leaves empty strings in user-facing copy', () => {
    const strings = (value: unknown): string[] =>
      typeof value === 'string'
        ? [value]
        : value && typeof value === 'object'
          ? Object.values(value).flatMap(strings)
          : [];
    for (const locale of locales) expect(strings(t(locale)).filter((s) => s.trim() === '')).toEqual([]);
  });
});
