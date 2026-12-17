import { DEFAULT_LOCALE, type Locale } from '@taplens/shared/i18n';

/**
 * A page of the landing in the popup's language: English lives at the root (`/support`), the other
 * languages under their prefix (`/it/support`). `siteUrl` is the validated WXT_SITE_URL (no
 * trailing slash). Derived, not configured: a link to our own site cannot be mis-pointed by a
 * variable (the 0.3.0/0.4.0 "report form" opened the ingest function's JSON error).
 */
export const sitePageUrl = (siteUrl: string, locale: Locale, page: '/support' | '/privacy'): string =>
  `${siteUrl}${locale === DEFAULT_LOCALE ? '' : `/${locale}`}${page}`;
