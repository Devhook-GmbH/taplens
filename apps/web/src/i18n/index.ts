import { en } from './en';
import { it } from './it';
import type { Dictionary, Locale } from './types';

export type { Dictionary, Faq, Feature, Locale, Plan } from './types';

const dictionaries: Record<Locale, Dictionary> = { it, en };

export const locales = ['it', 'en'] as const satisfies readonly Locale[];
export const defaultLocale: Locale = 'it';

export const t = (locale: Locale): Dictionary => dictionaries[locale];

/** Path for a locale; the default locale is served without prefix. */
export const localePath = (locale: Locale, path = '/'): string => {
  const clean = path === '/' ? '' : path;
  return locale === defaultLocale ? clean || '/' : `/${locale}${clean}`;
};

export const htmlLang: Record<Locale, string> = { it: 'it-IT', en: 'en-US' };
