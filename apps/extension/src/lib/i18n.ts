import { isLocalePreference, type Locale, type LocalePreference, resolveLocale } from '@taplens/shared/i18n';
import { useCallback, useEffect, useState } from 'react';

/** Port for the persisted language preference (chrome.storage in production, fakes in tests). */
export interface LanguagePreference {
  getValue(): Promise<string>;
  setValue(value: string): Promise<void>;
  watch(callback: (value: string) => void): () => void;
}

/** Browser languages in priority order: the browser UI language first, then navigator.languages. */
export const browserLanguages = (uiLanguage?: () => string): string[] => {
  const languages: string[] = [];
  try {
    const ui = uiLanguage?.();
    if (ui) languages.push(ui);
  } catch {
    // chrome.i18n unavailable (tests, invalidated context): navigator still answers
  }
  return [...languages, ...(globalThis.navigator?.languages ?? []), globalThis.navigator?.language ?? ''];
};

/** Stored values are validated on read: anything unexpected behaves like "auto". */
export const parsePreference = (value: unknown): LocalePreference =>
  isLocalePreference(value) ? value : 'auto';

/**
 * Reactive UI language. Re-renders instantly when the preference changes in this view or in any
 * other extension view (popup ⇄ overlay) through the storage watch.
 */
export const useLocale = (port: LanguagePreference, languages: readonly string[]) => {
  const [preference, setPreferenceState] = useState<LocalePreference>('auto');

  useEffect(() => {
    port
      .getValue()
      .then((value) => setPreferenceState(parsePreference(value)))
      .catch(() => setPreferenceState('auto'));
    try {
      return port.watch((value) => setPreferenceState(parsePreference(value)));
    } catch {
      return undefined;
    }
  }, [port]);

  const setPreference = useCallback(
    (next: LocalePreference) => {
      setPreferenceState(next);
      port.setValue(next).catch(() => undefined); // storage failure: keep the choice for this view
    },
    [port],
  );

  const locale: Locale = resolveLocale(preference, languages);
  return { locale, preference, setPreference };
};
