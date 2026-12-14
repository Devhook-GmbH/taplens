import { useCallback, useEffect, useState } from 'react';

/** Colour themes (packages/ui adaptive-theme.css). "dark" is the default palette of tokens.css. */
export const THEMES = ['dark', 'light', 'endstep', 'system'] as const;
export type ThemePreference = (typeof THEMES)[number];
export const DEFAULT_THEME: ThemePreference = 'dark';

/** Port for the persisted theme (chrome.storage in production, fakes in tests). Values are untrusted. */
export interface ThemePort {
  getValue(): Promise<string>;
  setValue(value: string): Promise<void>;
  watch(callback: (value: string) => void): () => void;
}

/** A known theme, or the default for anything else (an older or corrupt stored value never breaks the UI). */
export const parseTheme = (value: unknown): ThemePreference =>
  (THEMES as readonly unknown[]).includes(value) ? (value as ThemePreference) : DEFAULT_THEME;

/**
 * The shared theme preference: one value for the dashboard, the popup and the in-game overlay. Every
 * surface watches it (chrome.storage.onChanged), so a change in Settings repaints the others live.
 */
export const useThemePreference = (port?: ThemePort) => {
  const [theme, setThemeState] = useState<ThemePreference>(DEFAULT_THEME);

  useEffect(() => {
    if (!port) return;
    Promise.resolve()
      .then(() => port.getValue())
      .then((value) => setThemeState(parseTheme(value)))
      .catch(() => undefined); // unreadable: keep the default
    try {
      return port.watch((value) => setThemeState(parseTheme(value)));
    } catch {
      return undefined;
    }
  }, [port]);

  const setTheme = useCallback(
    (next: ThemePreference) => {
      setThemeState(next);
      port?.setValue(next).catch(() => undefined); // storage failure: keep the choice for this view
    },
    [port],
  );

  return { theme, setTheme };
};

/** Extension pages: the preference sets `data-theme` on <html>, and the adaptive tokens do the rest. */
export const useDocumentTheme = (port?: ThemePort) => {
  const preference = useThemePreference(port);
  useEffect(() => {
    document.documentElement.dataset.theme = preference.theme;
  }, [preference.theme]);
  return preference;
};
