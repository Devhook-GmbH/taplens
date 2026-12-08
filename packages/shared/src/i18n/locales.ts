/**
 * Supported UI languages, shared by the landing page, the admin dashboard and the extension.
 * English is the master language and the fallback for anything we cannot match.
 */
export const LOCALES = ['en', 'it', 'de', 'es', 'fr'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

/** A persisted user choice: an explicit language, or "auto" (follow the browser). */
export type LocalePreference = 'auto' | Locale;

/** Endonyms: a language is always offered in its own language in a switcher. */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = {
  en: 'English',
  it: 'Italiano',
  de: 'Deutsch',
  es: 'Español',
  fr: 'Français',
};

/** BCP 47 tags used for `<html lang>`, `hreflang`, `Intl` and JSON-LD `inLanguage`. */
export const LOCALE_TAGS: Readonly<Record<Locale, string>> = {
  en: 'en-US',
  it: 'it-IT',
  de: 'de-DE',
  es: 'es-ES',
  fr: 'fr-FR',
};

// Zod-free on purpose: this module ships to the browser (landing islands, overlay), so it stays tiny.
export const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' && (LOCALES as readonly string[]).includes(value);

export const isLocalePreference = (value: unknown): value is LocalePreference =>
  value === 'auto' || isLocale(value);

/** Maps any BCP 47 tag ("de-AT", "pt_BR", "FR") to a supported locale, by primary language subtag. */
export const matchLocale = (tag: string | null | undefined): Locale | null => {
  const primary = tag?.trim().toLowerCase().split(/[-_]/)[0];
  return isLocale(primary) ? primary : null;
};

/** First supported locale in preference order, else the fallback (English). */
export const negotiateLocale = (
  preferred: ReadonlyArray<string | null | undefined>,
  fallback: Locale = DEFAULT_LOCALE,
): Locale => {
  for (const tag of preferred) {
    const match = matchLocale(tag);
    if (match) return match;
  }
  return fallback;
};

/**
 * Parses an HTTP `Accept-Language` header into tags ordered by quality (stable for equal q).
 * Malformed entries and `q=0` ("not acceptable") are dropped.
 */
export const parseAcceptLanguage = (header: string | null | undefined): string[] =>
  (header ?? '')
    .split(',')
    .map((part, index) => {
      const [tag = '', ...params] = part.trim().split(';');
      const q = params.map((p) => p.trim().match(/^q=([01](?:\.\d{1,3})?)$/)?.[1]).find(Boolean);
      return { tag: tag.trim(), q: q === undefined ? 1 : Number(q), index };
    })
    .filter(({ tag, q }) => /^(?:[a-z]{1,8}(?:-[a-z0-9]{1,8})*|\*)$/i.test(tag) && q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index)
    .map(({ tag }) => tag);

/** Resolves a stored preference: explicit choice wins, "auto"/unknown follows the browser. */
export const resolveLocale = (
  preference: unknown,
  browserLanguages: ReadonlyArray<string | null | undefined>,
): Locale => (isLocale(preference) ? preference : negotiateLocale(browserLanguages));
