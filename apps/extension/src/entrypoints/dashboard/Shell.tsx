import { LOCALE_NAMES, LOCALE_TAGS, LOCALES, type Locale, type LocalePreference } from '@taplens/shared/i18n';
import { LensIcon } from '@taplens/ui';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { Select } from '../../components/Select';
import type { ExtensionMessages } from '../../locales';
import { THEMES, type ThemePreference } from './theme';

type Strings = ExtensionMessages['dashboard'];

export const VIEWS = ['overview', 'matches', 'decks', 'guides', 'data'] as const;
export type View = (typeof VIEWS)[number];

/** Product and publisher links (validated env, composed in main.tsx). */
export interface About {
  readonly version: string;
  readonly siteUrl: string;
  readonly companyName: string;
  readonly companyUrl: string;
}

const cx = (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(' ');
const ring = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lens-400';

/** One 16px stroke icon per section (paths only: no icon library in the bundle). */
const ICONS: Record<View, string> = {
  overview: 'M2.5 13.5h11M4.5 11V7.5M8 11V3.5M11.5 11V6',
  matches: 'M3 4h10M3 8h10M3 12h6',
  decks: 'M5 2.5h7.5v9M3.5 4.5h7v9h-7z',
  guides: 'M3.5 2.5h9v11h-9zM6 5.5h4M6 8h4M6 10.5h2',
  data: 'M3 4c0-1 2.2-1.5 5-1.5s5 .5 5 1.5v8c0 1-2.2 1.5-5 1.5S3 13 3 12zM3 4c0 1 2.2 1.5 5 1.5S13 5 13 4M3 8c0 1 2.2 1.5 5 1.5S13 9 13 8',
};
const THEME_ICONS: Record<ThemePreference, string> = {
  light:
    'M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1',
  dark: 'M13 9.5A5.5 5.5 0 0 1 6.5 3 5.5 5.5 0 1 0 13 9.5z',
  system: 'M2.5 3.5h11v7h-11zM6 13.5h4M8 10.5v3',
};

const Icon = ({ d, className = 'size-4' }: { d: string; className?: string }) => (
  <svg viewBox="0 0 16 16" className={cx('shrink-0', className)} aria-hidden="true">
    <path
      d={d}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const External = ({ href, children, s }: { href: string; children: ReactNode; s: Strings }) => (
  <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    className={cx(
      'inline-flex min-h-6 items-center rounded text-ink-200 underline-offset-2 hover:text-ink-50 hover:underline',
      ring,
    )}
  >
    {children}
    <span className="sr-only"> {s.newTab}</span>
  </a>
);

const viewLabel = (view: View, s: Strings) =>
  ({
    overview: s.navOverview,
    matches: s.navMatches,
    decks: s.navDecks,
    guides: s.navGuides,
    data: s.navData,
  })[view];

/** Logo, sections and the publisher credit: the desktop sidebar and the narrow-screen drawer. */
const SidebarContent = ({
  s,
  view,
  about,
  locale,
  onNavigate,
}: {
  s: Strings;
  view: View;
  about: About;
  locale: Locale;
  onNavigate: (view: View) => void;
}) => {
  const [before = '', after = ''] = s.builtBy.split('{company}');
  const privacyUrl = `${about.siteUrl}${locale === 'en' ? '' : `/${locale}`}/privacy`;
  return (
    <>
      <div className="flex items-center gap-2.5 px-5 pt-5 pb-6">
        <LensIcon className="size-7 text-lens-400" />
        <span className="font-display text-lg font-semibold tracking-tight text-ink-50">TapLens</span>
        <span className="rounded-full border border-lens-400/30 bg-lens-400/10 px-2 py-0.5 font-mono text-[0.6875rem] text-lens-300">
          v{about.version}
        </span>
      </div>
      <nav aria-label={s.navLabel} className="px-3">
        <ul className="space-y-1">
          {VIEWS.map((v) => (
            <li key={v}>
              <a
                href={`#${v}`}
                aria-current={view === v ? 'page' : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate(v);
                }}
                className={cx(
                  'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm transition duration-200 ease-lens',
                  ring,
                  view === v
                    ? 'bg-lens-400/12 font-medium text-ink-50'
                    : 'text-ink-300 hover:bg-ink-50/5 hover:text-ink-50',
                )}
              >
                <Icon d={ICONS[v]} className={cx('size-4', view === v && 'text-lens-400')} />
                {viewLabel(v, s)}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <footer className="mt-auto space-y-1.5 border-t border-ink-50/8 px-5 py-4 text-xs text-ink-300">
        <p>
          {before}
          <External href={about.companyUrl} s={s}>
            {about.companyName}
          </External>
          {after}
        </p>
        <p className="flex flex-wrap gap-x-4">
          <External href={about.siteUrl} s={s}>
            {s.linkWebsite}
          </External>
          <External href={privacyUrl} s={s}>
            {s.linkPrivacy}
          </External>
        </p>
      </footer>
    </>
  );
};

/** Light / Dark / System as three toggle buttons (one pressed). */
const ThemeToggle = ({
  s,
  theme,
  onChange,
}: {
  s: Strings;
  theme: ThemePreference;
  onChange: (theme: ThemePreference) => void;
}) => {
  const names = { light: s.themeLight, dark: s.themeDark, system: s.themeSystem };
  return (
    <fieldset className="flex rounded-full border border-ink-50/12 bg-ink-900 p-0.5">
      <legend className="sr-only">{s.theme}</legend>
      {THEMES.map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={theme === t}
          aria-label={names[t]}
          title={names[t]}
          onClick={() => onChange(t)}
          className={cx(
            'grid size-9 cursor-pointer place-items-center rounded-full transition duration-200 ease-lens pointer-coarse:size-11',
            ring,
            theme === t ? 'bg-ink-700 text-ink-50' : 'text-ink-300 hover:text-ink-50',
          )}
        >
          <Icon d={THEME_ICONS[t]} />
        </button>
      ))}
    </fieldset>
  );
};

/**
 * App shell: a 240px sidebar (a modal drawer below `md`), a sticky header with the view title, the
 * storage status, the theme and the language, and the main region. Section changes move focus to the
 * new title so screen readers announce it.
 */
export const Shell = ({
  s,
  view,
  onNavigate,
  about,
  locale,
  title,
  subtitle,
  status,
  theme,
  onTheme,
  language,
  onLanguage,
  headingRef,
  children,
}: {
  s: Strings;
  view: View;
  onNavigate: (view: View) => void;
  about: About;
  locale: Locale;
  title: string;
  subtitle: string;
  status: { tone: 'ok' | 'busy' | 'error'; text: string };
  theme: ThemePreference;
  onTheme: (theme: ThemePreference) => void;
  language: LocalePreference;
  onLanguage: (language: LocalePreference) => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
  children: ReactNode;
}) => {
  const [drawer, setDrawer] = useState(false);
  const drawerRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = drawerRef.current;
    if (!drawer || !dialog || dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, [drawer]);
  const closeDrawer = () => {
    const dialog = drawerRef.current;
    if (dialog?.open && typeof dialog.close === 'function') dialog.close();
    else setDrawer(false);
  };

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[240px_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only z-50 rounded-full bg-lens-400 px-4 py-2 text-sm font-semibold text-ink-950 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {s.skipToContent}
      </a>
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r border-ink-50/8 bg-ink-900 md:flex">
        <SidebarContent s={s} view={view} about={about} locale={locale} onNavigate={onNavigate} />
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-ink-50/8 bg-ink-950/90 px-4 py-3 backdrop-blur-md md:px-8">
          <button
            type="button"
            aria-haspopup="dialog"
            aria-label={s.menuOpen}
            onClick={() => setDrawer(true)}
            className={cx(
              'grid size-11 cursor-pointer place-items-center rounded-full text-ink-200 hover:bg-ink-50/5 md:hidden',
              ring,
            )}
          >
            <Icon d="M2.5 4h11M2.5 8h11M2.5 12h11" className="size-5" />
          </button>
          <div className="min-w-48 flex-1">
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="truncate font-display text-xl font-semibold tracking-tight text-ink-50 outline-none"
            >
              {title}
            </h1>
            <p className="truncate text-sm text-ink-300">{subtitle}</p>
          </div>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            <p
              className={cx(
                'inline-flex min-h-8 items-center gap-2 rounded-full border px-3 text-xs',
                status.tone === 'error'
                  ? 'border-warn-400/40 bg-warn-400/10 text-ink-100'
                  : 'border-ink-50/12 text-ink-200',
              )}
            >
              <span
                aria-hidden="true"
                className={cx(
                  'size-2 rounded-full',
                  status.tone === 'ok'
                    ? 'bg-lens-400'
                    : status.tone === 'error'
                      ? 'bg-warn-400'
                      : 'bg-ink-400',
                )}
              />
              {status.text}
            </p>
            <ThemeToggle s={s} theme={theme} onChange={onTheme} />
            <Select
              label={s.language}
              hideLabel
              className="w-40"
              value={language}
              onChange={onLanguage}
              options={[
                { value: 'auto', label: s.languageAuto },
                ...LOCALES.map((l) => ({ value: l, label: LOCALE_NAMES[l], lang: LOCALE_TAGS[l] })),
              ]}
            />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="@container flex-1 space-y-6 px-4 py-6 outline-none md:px-8">
          {children}
        </main>
      </div>

      {drawer && (
        <dialog
          ref={drawerRef}
          aria-label={s.navLabel}
          onClose={() => setDrawer(false)}
          className="m-0 h-dvh max-h-none w-72 max-w-[85vw] flex-col border-r border-ink-50/10 bg-ink-900 p-0 text-ink-100 backdrop:bg-ink-950/70 open:flex"
        >
          <button
            type="button"
            onClick={closeDrawer}
            aria-label={s.menuClose}
            className={cx(
              'absolute top-3 right-3 grid size-11 cursor-pointer place-items-center rounded-full text-ink-300 hover:bg-ink-50/5',
              ring,
            )}
          >
            <Icon d="m4 4 8 8M12 4l-8 8" />
          </button>
          <SidebarContent
            s={s}
            view={view}
            about={about}
            locale={locale}
            onNavigate={(v) => {
              closeDrawer();
              onNavigate(v);
            }}
          />
        </dialog>
      )}
    </div>
  );
};
