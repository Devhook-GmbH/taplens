import { defaultLocale, type Locale, locales } from '../i18n';

/** Static paths for every non-default locale: /it, /de, /es, /fr (English lives at the root). */
export const localizedPaths = () =>
  locales
    .filter((l) => l !== defaultLocale)
    .map((lang) => ({ params: { lang }, props: { locale: lang as Locale } }));
