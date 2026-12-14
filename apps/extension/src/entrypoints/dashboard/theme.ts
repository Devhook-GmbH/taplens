import { useCallback, useEffect, useState } from 'react';

export const THEMES = ['light', 'dark', 'system'] as const;
export type ThemePreference = (typeof THEMES)[number];

/** Port for the persisted theme (chrome.storage in production, fakes in tests). Values are untrusted. */
export interface ThemePort {
  getValue(): Promise<string>;
  setValue(value: string): Promise<void>;
  watch(callback: (value: string) => void): () => void;
}

/** Anything but an explicit "light" or "dark" follows the system (`prefers-color-scheme`). */
export const parseTheme = (value: unknown): ThemePreference =>
  value === 'light' || value === 'dark' ? value : 'system';

/**
 * Light / Dark / System theme of the dashboard: the preference sets `data-theme` on <html>, and the
 * adaptive tokens (tokens.css, `light-dark()`) do the rest. "system" needs no script at all, so the
 * first paint already follows the OS; an explicit choice applies as soon as storage answers.
 */
export const useTheme = (port?: ThemePort) => {
  const [theme, setThemeState] = useState<ThemePreference>('system');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    if (!port) return;
    Promise.resolve()
      .then(() => port.getValue())
      .then((value) => setThemeState(parseTheme(value)))
      .catch(() => undefined); // unreadable: keep following the system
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
