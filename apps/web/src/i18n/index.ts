import { DEFAULT_LOCALE, LOCALE_TAGS, LOCALES, type Locale } from '@taplens/shared/i18n';
import { withSupportedBrowsers } from '../lib/availability';
import { de } from './de';
import { en } from './en';
import { es } from './es';
import { fr } from './fr';
import { it } from './it';
import type { Dictionary } from './types';

export type { Dictionary, Faq, Feature, LegalDocument, Locale, Plan } from './types';

/**
 * Landing dictionaries, checked against the English master at build time (astro.config.ts), with the
 * browser copy matching what users can install today (lib/availability.ts › FIREFOX_ADDON).
 */
export const dictionaries: Readonly<Record<Locale, Dictionary>> = {
  en: withSupportedBrowsers(en),
  it: withSupportedBrowsers(it),
  de: withSupportedBrowsers(de),
  es: withSupportedBrowsers(es),
  fr: withSupportedBrowsers(fr),
};

export const locales = LOCALES;
export const defaultLocale: Locale = DEFAULT_LOCALE;

export const t = (locale: Locale): Dictionary => dictionaries[locale];

/** Path for a locale; English (default) is served without prefix: "/", "/it", "/de/privacy". */
export const localePath = (locale: Locale, path = '/'): string => {
  const clean = path === '/' ? '' : path;
  return locale === defaultLocale ? clean || '/' : `/${locale}${clean}`;
};

/** Locale-less path of a URL path ("/de/privacy" → "/privacy", "/fr" → "/"). */
export const unlocalizedPath = (pathname: string): string => {
  const [, first = '', ...rest] = pathname.split('/');
  if ((locales as readonly string[]).includes(first) && first !== defaultLocale) return `/${rest.join('/')}`;
  return pathname || '/';
};

export const htmlLang: Readonly<Record<Locale, string>> = LOCALE_TAGS;
