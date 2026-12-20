import { LOCALE_NAMES, LOCALE_TAGS, LOCALES } from '@taplens/shared/i18n';
import { LensIcon } from '@taplens/ui';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { browser } from 'wxt/browser';
import { useBugReport } from '../../components/BugReport';
import { TelemetrySwitch } from '../../components/TelemetrySwitch';
import { accountApi } from '../../lib/account/account-client';
import { bugReportApi } from '../../lib/bug-report/page-api';
import { ACCOUNT_SYNC, env } from '../../lib/env';
import { browserLanguages, type LanguagePreference, parsePreference, useLocale } from '../../lib/i18n';
import { type StatsSummary, sendMessage } from '../../lib/messaging';
import { useCatalogueArchetypes } from '../../lib/metagame/use-archetypes';
import { activeDeckId, localePreference, themePreference } from '../../lib/settings';
import { sitePageUrl } from '../../lib/site-links';
import { useDocumentTheme } from '../../lib/theme';
import { extensionMessages } from '../../locales';
import { AccountSection } from './AccountSection';
import { type DeckApi, DeckPicker } from './DeckPicker';

type Stats = { status: 'loading' } | { status: 'ready'; data: StatsSummary } | { status: 'error' };

const Stat = ({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) => (
  <div className="rounded-2xl border border-ink-50/6 bg-ink-900 px-3 py-2.5">
    <dt className="text-[0.6875rem] tracking-wide text-ink-300 uppercase">{label}</dt>
    <dd
      className={`mt-0.5 font-display text-xl font-semibold tabular-nums ${accent ? 'text-lens-400' : 'text-ink-50'}`}
    >
      {value}
    </dd>
  </div>
);

const Notice = ({ children }: { children: string }) => (
  <p
    role="alert"
    className="rounded-2xl border border-warn-400/25 bg-warn-400/8 p-3 text-sm leading-relaxed text-ink-100"
  >
    {children}
  </p>
);

const uiLanguage = () => browser.i18n.getUILanguage();

/** Deck operations live in the background (IndexedDB); the popup only sends typed messages. */
const loadCatalogue = () => sendMessage('metagame:catalogue', undefined);

const deckApi: DeckApi = {
  list: () => sendMessage('deck:list'),
  import: (input) => sendMessage('deck:import', input),
  analyze: (text) => sendMessage('deck:analyze', text),
  remove: (id) => sendMessage('deck:delete', id),
};

export const App = ({
  language = localePreference as LanguagePreference,
}: {
  language?: LanguagePreference;
}) => {
  const languages = useMemo(() => browserLanguages(uiLanguage), []);
  const { locale, preference, setPreference } = useLocale(language, languages);
  const strings = extensionMessages[locale].popup;
  useDocumentTheme(themePreference);
  const archetypes = useCatalogueArchetypes(loadCatalogue);
  const percent = useMemo(
    () => new Intl.NumberFormat(LOCALE_TAGS[locale], { style: 'percent', maximumFractionDigits: 0 }),
    [locale],
  );
  const formatRate = (rate: number | null) => (rate === null ? '—' : percent.format(rate));

  const [stats, setStats] = useState<Stats>({ status: 'loading' });
  const bugReport = useBugReport(
    strings,
    useMemo(() => bugReportApi(locale), [locale]),
  );
  const languageId = useId();

  useEffect(() => {
    document.documentElement.lang = LOCALE_TAGS[locale];
  }, [locale]);

  const loadStats = useCallback(() => {
    setStats({ status: 'loading' });
    // Background unreachable (restarting, extension updated) ⇒ explicit error state, never an endless spinner.
    sendMessage('stats:summary')
      .then((data) => setStats({ status: 'ready', data }))
      .catch(() => setStats({ status: 'error' }));
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  return (
    <main className="space-y-4 p-4">
      <header className="flex items-center gap-2.5">
        <LensIcon className="size-6 text-lens-400" />
        <h1 className="flex-1 font-display text-base font-semibold tracking-tight">{strings.title}</h1>
        <a
          href={env.WXT_SITE_URL}
          target="_blank"
          rel="noopener"
          className="inline-flex min-h-11 items-center rounded-full px-2 text-xs text-ink-300 hover:text-ink-100"
        >
          {strings.website}
        </a>
      </header>

      {stats.status === 'error' ? (
        <div className="space-y-2">
          <Notice>{strings.statsError}</Notice>
          <button
            type="button"
            onClick={loadStats}
            className="min-h-11 cursor-pointer rounded-full border border-ink-50/10 px-4 text-sm text-ink-100 hover:bg-ink-50/5"
          >
            {strings.retry}
          </button>
        </div>
      ) : stats.status === 'ready' && stats.data.matches === 0 ? (
        <p className="rounded-2xl border border-dashed border-ink-50/10 p-4 text-sm leading-relaxed text-ink-300">
          {strings.empty}
        </p>
      ) : (
        <dl className="grid grid-cols-2 gap-2" aria-busy={stats.status === 'loading'}>
          <Stat label={strings.matches} value={stats.status === 'ready' ? String(stats.data.matches) : '…'} />
          <Stat
            label={strings.winRate}
            value={stats.status === 'ready' ? formatRate(stats.data.winRate) : '…'}
            accent
          />
          <Stat
            label={strings.onThePlay}
            value={stats.status === 'ready' ? formatRate(stats.data.playWinRate) : '…'}
          />
          <Stat
            label={strings.onTheDraw}
            value={stats.status === 'ready' ? formatRate(stats.data.drawWinRate) : '…'}
          />
        </dl>
      )}

      <DeckPicker strings={strings} api={deckApi} active={activeDeckId} archetypes={archetypes} />

      <button
        type="button"
        onClick={() => void browser.tabs.create({ url: browser.runtime.getURL('/dashboard.html') })}
        className="min-h-11 w-full cursor-pointer rounded-full bg-lens-400 text-sm font-semibold text-ink-950 transition hover:bg-lens-300"
      >
        {strings.openDashboard}
      </button>

      <TelemetrySwitch
        label={strings.telemetry}
        hint={strings.telemetryHint}
        className="rounded-2xl bg-ink-900 p-3"
      />

      <div className="flex items-center justify-between gap-3 rounded-2xl bg-ink-900 p-3">
        <label htmlFor={languageId} className="text-sm font-medium text-ink-100">
          {strings.language}
        </label>
        <select
          id={languageId}
          value={preference}
          onChange={(event) => setPreference(parsePreference(event.target.value))}
          className="min-h-11 cursor-pointer rounded-xl border border-ink-50/10 bg-ink-800 px-2 text-sm text-ink-50"
        >
          <option value="auto">{strings.languageAuto}</option>
          {LOCALES.map((l) => (
            <option key={l} value={l} lang={LOCALE_TAGS[l]}>
              {LOCALE_NAMES[l]}
            </option>
          ))}
        </select>
      </div>

      {/* Optional account (ADR-0017): a build-time constant, so builds with the flag off drop it. */}
      {ACCOUNT_SYNC && (
        <AccountSection
          api={accountApi}
          locale={locale}
          title={strings.account}
          privacyUrl={sitePageUrl(env.WXT_SITE_URL, locale, '/privacy')}
        />
      )}

      <div className="space-y-2">
        {bugReport.failure}
        <button
          type="button"
          onClick={bugReport.open}
          aria-haspopup="dialog"
          className="min-h-11 w-full cursor-pointer rounded-full border border-ink-50/10 text-sm text-ink-200 transition hover:bg-ink-50/5"
        >
          {strings.reportBug}
        </button>
      </div>

      {bugReport.dialog}
    </main>
  );
};
