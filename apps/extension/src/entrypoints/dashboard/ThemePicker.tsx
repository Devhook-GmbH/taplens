import { THEMES, type ThemePreference } from '../../lib/theme';
import type { ExtensionMessages } from '../../locales';

type Strings = ExtensionMessages['dashboard'];

/**
 * Dark / Light / Endstep / System as a native radio group (arrow keys, one tab stop). Each swatch is
 * scoped with its own `data-theme`, so the preview is the real palette, not a copy of its values.
 */
export const ThemePicker = ({
  s,
  theme,
  onChange,
}: {
  s: Strings;
  theme: ThemePreference;
  onChange: (theme: ThemePreference) => void;
}) => {
  const text: Record<ThemePreference, [string, string]> = {
    dark: [s.themeDark, s.themeDarkHint],
    light: [s.themeLight, s.themeLightHint],
    endstep: [s.themeEndstep, s.themeEndstepHint],
    system: [s.themeSystem, s.themeSystemHint],
  };
  return (
    <fieldset className="grid gap-3 @lg:grid-cols-2 @3xl:grid-cols-4">
      <legend className="sr-only">{s.theme}</legend>
      {THEMES.map((t) => (
        <label
          key={t}
          className="group flex cursor-pointer flex-col gap-3 rounded-xl border border-ink-50/12 p-3 transition duration-200 ease-lens hover:border-ink-50/25 has-checked:border-lens-400 has-checked:bg-lens-400/8 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-lens-400"
        >
          <span
            data-theme={t}
            aria-hidden="true"
            className="flex h-12 items-end gap-1.5 rounded-lg border border-ink-50/10 bg-ink-950 p-2"
          >
            <span className="h-full flex-1 rounded-md bg-ink-800" />
            <span className="size-3 rounded-full bg-lens-400" />
            <span className="size-3 rounded-full bg-flare-400" />
          </span>
          <span className="flex items-start gap-2">
            <input
              type="radio"
              name="theme"
              value={t}
              checked={theme === t}
              onChange={() => onChange(t)}
              className="mt-0.5 size-4 shrink-0 accent-lens-500 focus-visible:outline-none"
            />
            <span>
              <span className="block text-sm font-medium text-ink-50">{text[t][0]}</span>
              <span className="block text-xs text-ink-300">{text[t][1]}</span>
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
};
