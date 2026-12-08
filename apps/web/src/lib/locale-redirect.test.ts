import { describe, expect, it } from 'vitest';
import { LOCALE_STORAGE_KEY, localeRedirectScript, localeRedirectTarget } from './locale-redirect';

const base = {
  pathname: '/',
  search: '',
  hash: '',
  stored: null,
  languages: ['en-US'],
  locales: ['en', 'it', 'de', 'es', 'fr'],
  defaultLocale: 'en',
};

describe('localeRedirectTarget', () => {
  it('sends first-time visitors to their browser language, keeping path, query and hash', () => {
    expect(localeRedirectTarget({ ...base, languages: ['de-AT', 'en'] })).toBe('/de');
    expect(
      localeRedirectTarget({ ...base, pathname: '/privacy', search: '?a=1', hash: '#x', languages: ['fr'] }),
    ).toBe('/fr/privacy?a=1#x');
    expect(localeRedirectTarget({ ...base, languages: ['pt-BR', 'es-419'] })).toBe('/es');
  });

  it('stays on English when the browser prefers English or an unsupported language', () => {
    expect(localeRedirectTarget(base)).toBeNull();
    expect(localeRedirectTarget({ ...base, languages: ['ja', undefined, null] })).toBeNull();
    expect(localeRedirectTarget({ ...base, languages: [] })).toBeNull();
  });

  it('lets an explicit stored choice win over the browser', () => {
    expect(localeRedirectTarget({ ...base, stored: 'it', languages: ['de'] })).toBe('/it');
    expect(localeRedirectTarget({ ...base, stored: 'en', languages: ['de'] })).toBeNull();
    expect(localeRedirectTarget({ ...base, stored: 'xx', languages: ['fr'] })).toBe('/fr');
  });

  it('never redirects away from a localized URL the visitor chose', () => {
    expect(localeRedirectTarget({ ...base, pathname: '/it', languages: ['de'] })).toBeNull();
    expect(localeRedirectTarget({ ...base, pathname: '/fr/cookie', stored: 'de' })).toBeNull();
  });

  it('serialises into a self-contained inline script', () => {
    const script = localeRedirectScript(base.locales, 'en');
    expect(script).toContain(JSON.stringify(LOCALE_STORAGE_KEY));
    expect(script).toContain('location.replace');
    // Executes stand-alone (no imports) in a fake browser environment.
    const replace: string[] = [];
    const run = new Function('location', 'localStorage', 'navigator', script);
    run(
      { pathname: '/', search: '', hash: '', replace: (u: string) => replace.push(u) },
      { getItem: () => null },
      { languages: ['it-IT'] },
    );
    run(
      { pathname: '/', search: '', hash: '', replace: (u: string) => replace.push(u) },
      {
        getItem: () => {
          throw new Error('blocked');
        },
      },
      { language: 'es' },
    );
    expect(replace).toEqual(['/it', '/es']);
  });
});
