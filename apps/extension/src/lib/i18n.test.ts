import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { browserLanguages, type LanguagePreference, parsePreference, useLocale } from './i18n';

const port = (overrides: Partial<LanguagePreference> = {}): LanguagePreference => ({
  getValue: vi.fn(async () => 'auto'),
  setValue: vi.fn(async () => undefined),
  watch: vi.fn(() => () => undefined),
  ...overrides,
});

describe('extension i18n', () => {
  it('puts the browser UI language first and survives a missing chrome.i18n', () => {
    expect(browserLanguages(() => 'de')[0]).toBe('de');
    expect(
      browserLanguages(() => {
        throw new Error('i18n unavailable');
      })[0],
    ).toBe(navigator.languages[0] ?? navigator.language);
    expect(browserLanguages(() => '')).not.toContain('');
  });

  it('validates stored preferences on read', () => {
    expect(parsePreference('fr')).toBe('fr');
    expect(parsePreference('auto')).toBe('auto');
    expect(parsePreference('pt')).toBe('auto');
    expect(parsePreference(42)).toBe('auto');
  });

  it('follows the browser on "auto", then an explicit choice, persisted', async () => {
    const p = port();
    const { result } = renderHook(() => useLocale(p, ['es-MX']));
    await waitFor(() => expect(p.getValue).toHaveBeenCalled());
    expect(result.current.locale).toBe('es');
    act(() => result.current.setPreference('it'));
    expect(result.current.locale).toBe('it');
    expect(p.setValue).toHaveBeenCalledWith('it');
  });

  it('falls back to English for unsupported browsers and to "auto" when storage fails', async () => {
    const p = port({
      getValue: () => Promise.reject(new Error('context invalidated')),
      setValue: () => Promise.reject(new Error('quota')),
      watch: () => {
        throw new Error('no storage');
      },
    });
    const { result } = renderHook(() => useLocale(p, ['ja-JP']));
    await waitFor(() => expect(result.current.preference).toBe('auto'));
    expect(result.current.locale).toBe('en');
    act(() => result.current.setPreference('de'));
    expect(result.current.locale).toBe('de'); // kept for this view even if persisting failed
  });
});
