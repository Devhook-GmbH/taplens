/**
 * First-visit language detection for the static landing (no server, no cookies).
 *
 * Only the unprefixed (English, x-default) URLs redirect: a localized URL the visitor opened on
 * purpose (search result, shared link) is always respected. An explicit choice stored by the
 * language switcher wins over the browser languages.
 *
 * SELF-CONTAINED on purpose: it is serialised with `Function.prototype.toString()` into a tiny
 * inline <head> script (hashed by Astro's CSP) so the redirect happens before first paint.
 * Do not reference anything outside its parameters.
 */
export function localeRedirectTarget(input: {
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
  readonly stored: string | null;
  readonly languages: ReadonlyArray<string | null | undefined>;
  readonly locales: readonly string[];
  readonly defaultLocale: string;
}): string | null {
  const { pathname, locales, defaultLocale } = input;
  const first = pathname.split('/')[1] ?? '';
  if (locales.indexOf(first) !== -1 && first !== defaultLocale) return null;
  let target: string | null = null;
  if (input.stored && locales.indexOf(input.stored) !== -1) target = input.stored;
  else {
    for (const tag of input.languages) {
      const primary = (tag ?? '').trim().toLowerCase().split(/[-_]/)[0] ?? '';
      if (locales.indexOf(primary) !== -1) {
        target = primary;
        break;
      }
    }
  }
  if (!target || target === defaultLocale) return null;
  return `/${target}${pathname === '/' ? '' : pathname}${input.search}${input.hash}`;
}

/** Storage key of the explicit language choice (documented in the cookie policy). */
export const LOCALE_STORAGE_KEY = 'taplens.locale.v1';

/** The inline <head> script: runs `localeRedirectTarget` with the browser's state. */
export const localeRedirectScript = (locales: readonly string[], defaultLocale: string): string =>
  `(function(){try{var s=null;try{s=localStorage.getItem(${JSON.stringify(LOCALE_STORAGE_KEY)})}catch(e){}` +
  `var t=(${localeRedirectTarget.toString()})({pathname:location.pathname,search:location.search,hash:location.hash,` +
  `stored:s,languages:navigator.languages||[navigator.language],locales:${JSON.stringify(locales)},` +
  `defaultLocale:${JSON.stringify(defaultLocale)}});if(t)location.replace(t)}catch(e){}})();`;
