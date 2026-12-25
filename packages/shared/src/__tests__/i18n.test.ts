import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCALE,
  interpolate,
  isLocale,
  isLocalePreference,
  LOCALE_NAMES,
  LOCALE_TAGS,
  LOCALES,
  type Messages,
  matchLocale,
  negotiateLocale,
  parseAcceptLanguage,
  placeholdersOf,
  plural,
  pluralCategory,
  resolveLocale,
} from '../i18n/index.ts';
import {
  assertCompleteTranslations,
  LocalePreferenceSchema,
  messagesSchema,
  TranslationError,
  translationIssues,
} from '../i18n/schema.ts';

const master = {
  title: 'Hello {name}',
  nested: { count: '{n} cards in {zone}', plain: 'Plain' },
  list: ['One', 'Two'],
  items: [{ q: 'Q1', a: 'A1' }],
} as const;
type Dict = Messages<typeof master>;

const it_: Dict = {
  title: 'Ciao {name}',
  nested: { count: '{n} carte in {zone}', plain: 'Semplice' },
  list: ['Uno', 'Due'],
  items: [{ q: 'D1', a: 'R1' }],
};

describe('locales', () => {
  it('supports five languages with English as default', () => {
    expect(LOCALES).toEqual(['en', 'it', 'de', 'es', 'fr']);
    expect(DEFAULT_LOCALE).toBe('en');
    for (const locale of LOCALES) {
      expect(LOCALE_TAGS[locale]).toMatch(new RegExp(`^${locale}-[A-Z]{2}$`));
      expect(LOCALE_NAMES[locale].length).toBeGreaterThan(0);
    }
  });

  it('matches regional and oddly formatted tags by primary subtag', () => {
    expect(matchLocale('de-AT')).toBe('de');
    expect(matchLocale('FR_ca')).toBe('fr');
    expect(matchLocale(' es-419 ')).toBe('es');
    expect(matchLocale('pt-BR')).toBeNull();
    expect(matchLocale('')).toBeNull();
    expect(matchLocale(undefined)).toBeNull();
    expect(isLocale('it')).toBe(true);
    expect(isLocale('IT')).toBe(false);
  });

  it('negotiates the first supported language and falls back to English', () => {
    expect(negotiateLocale(['pt-BR', 'es-MX', 'en'])).toBe('es');
    expect(negotiateLocale(['ja', undefined, null])).toBe('en');
    expect(negotiateLocale([])).toBe('en');
    expect(negotiateLocale(['ja'], 'it')).toBe('it');
  });

  it('parses Accept-Language by quality, ignoring q=0 and garbage', () => {
    expect(parseAcceptLanguage('fr-CH, fr;q=0.9, en;q=0.8, de;q=0.7, *;q=0.5')).toEqual([
      'fr-CH',
      'fr',
      'en',
      'de',
      '*',
    ]);
    expect(parseAcceptLanguage('en;q=0.2, it;q=0.8, de;q=0')).toEqual(['it', 'en']);
    expect(parseAcceptLanguage('es;q=0.5, fr;q=0.5')).toEqual(['es', 'fr']);
    expect(parseAcceptLanguage('<script>, it;q=abc, de')).toEqual(['it', 'de']);
    expect(parseAcceptLanguage(undefined)).toEqual([]);
    expect(negotiateLocale(parseAcceptLanguage('pt;q=1, de-CH;q=0.6'))).toBe('de');
  });

  it('lets an explicit preference win over the browser', () => {
    expect(resolveLocale('fr', ['it-IT'])).toBe('fr');
    expect(resolveLocale('auto', ['it-IT'])).toBe('it');
    expect(resolveLocale('klingon', ['ja'])).toBe('en');
    expect(LocalePreferenceSchema.safeParse('auto').success).toBe(true);
    expect(LocalePreferenceSchema.safeParse('pt').success).toBe(false);
    expect(isLocalePreference('auto')).toBe(true);
    expect(isLocalePreference('de')).toBe(true);
    expect(isLocalePreference(null)).toBe(false);
  });
});

describe('messages', () => {
  it('extracts and interpolates placeholders', () => {
    expect(placeholdersOf('{b} and {a} and {b}')).toEqual(['a', 'b']);
    expect(placeholdersOf('no placeholders')).toEqual([]);
    expect(interpolate('Game {n} of {total}', { n: 2, total: 3 })).toBe('Game 2 of 3');
    expect(interpolate('Hi {missing}')).toBe('Hi {missing}');
  });

  it('accepts a complete translation', () => {
    expect(translationIssues(master, it_, 'it')).toEqual([]);
    expect(messagesSchema(master).safeParse(master).success).toBe(true);
  });

  it('reports missing keys, extra keys, wrong lengths, placeholders and empty strings', () => {
    const broken = {
      title: 'Ciao {nome}',
      nested: { count: '   ', typo: 'x' },
      list: ['Uno'],
      items: [{ q: 'D1' }],
    };
    expect(translationIssues(master, broken, 'xx').sort()).toEqual(
      [
        'xx: items.0.a: missing',
        'xx: list: must have exactly 2 items',
        'xx: nested.count: empty translation',
        'xx: nested.count: placeholders must be exactly [n, zone]',
        'xx: nested.plain: missing',
        'xx: nested: unknown keys typo',
        'xx: title: placeholders must be exactly [name]',
      ].sort(),
    );
  });

  it('rejects translations with too many array items', () => {
    expect(translationIssues(master, { ...it_, list: ['Uno', 'Due', 'Tre'] }, 'xx')).toEqual([
      'xx: list: must have exactly 2 items',
    ]);
  });

  it('rejects unsupported value types in a master dictionary', () => {
    expect(() => messagesSchema({ n: 42 })).toThrow(TypeError);
  });

  it('asserts every supported locale is present and complete', () => {
    const all = { en: master, it: it_, de: it_, es: it_, fr: it_ };
    expect(() => assertCompleteTranslations('test', all)).not.toThrow();
    expect(() => assertCompleteTranslations('test', { ...all, fr: undefined })).toThrow(
      /fr: dictionary missing/,
    );
    expect(() => assertCompleteTranslations('test', { ...all, de: { ...it_, title: 'Hallo' } })).toThrow(
      /de: title: placeholders must be exactly \[name\]/,
    );
    expect(() => assertCompleteTranslations('test', { it: it_ })).toThrow(/master dictionary missing/);
    try {
      assertCompleteTranslations('surface', { ...all, es: {} });
    } catch (error) {
      expect(error).toBeInstanceOf(TranslationError);
      expect((error as TranslationError).message).toMatch(/^\[i18n:surface\]/);
    }
  });
});

describe('plural', () => {
  const forms = { one: '{n} match vs {name}', other: '{n} matches vs {name}' } as const;

  it('picks the singular for one, the plural otherwise, and fills every placeholder', () => {
    expect(plural('en', 1, forms, { name: 'Burn' })).toBe('1 match vs Burn');
    expect(plural('en', 0, forms, { name: 'Burn' })).toBe('0 matches vs Burn');
    expect(plural('en', 3, forms, { name: 'Burn' })).toBe('3 matches vs Burn');
  });

  it('follows each locale: French counts 0 as singular, "many" falls back to the plural', () => {
    for (const locale of LOCALES) {
      expect(pluralCategory(locale, 1)).toBe('one');
      expect(pluralCategory(locale, 2)).toBe('other');
      expect(pluralCategory(locale, 1_000_000)).toBe('other');
    }
    expect(pluralCategory('fr', 0)).toBe('one');
    expect(pluralCategory('it', 0)).toBe('other');
  });
});
