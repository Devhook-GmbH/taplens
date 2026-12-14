import type { DiagnosticSnapshot } from '@taplens/shared';
import { LOCALE_NAMES, LOCALE_TAGS, LOCALES } from '@taplens/shared/i18n';
import { LensIcon } from '@taplens/ui';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { ACCOUNT_SYNC, env } from '../../lib/env';
import { browserLanguages, type LanguagePreference, parsePreference, useLocale } from '../../lib/i18n';
import { type StatsSummary, sendMessage } from '../../lib/messaging';
import { useCatalogueArchetypes } from '../../lib/metagame/use-archetypes';
import { isFirefox } from '../../lib/platform';
import { activeDeckId, localePreference, telemetryOptIn } from '../../lib/settings';
import {
  type PermissionsApi,
  requestAccountDataConsent,
  requestTechnicalDataConsent,
} from '../../lib/telemetry/firefox-consent';
import { extensionMessages } from '../../locales';
import type { AccountApi } from './AccountPanel';
import { AccountSection } from './AccountSection';
import { type DeckApi, DeckPicker } from './DeckPicker';

const accountApi: AccountApi = {
  status: () => sendMessage('account:status'),
  requestCode: (email) => sendMessage('account:request-code', email),
  verify: (email, code) => sendMessage('account:verify', { email, code }),
  sync: () => sendMessage('account:sync'),
  signOut: () => sendMessage('account:sign-out'),
  remove: () => sendMessage('account:delete'),
  consent: () =>
    isFirefox
      ? requestAccountDataConsent(browser.permissions as unknown as PermissionsApi)
      : Promise.resolve(true),
};

type Stats = { status: 'loading' } | { status: 'ready'; data: StatsSummary } | { status: 'error' };

const Stat = ({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) => (
  <div className="rounded-2xl border border-white/6 bg-ink-900 px-3 py-2.5">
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
  const archetypes = useCatalogueArchetypes(loadCatalogue);
  const percent = useMemo(
    () => new Intl.NumberFormat(LOCALE_TAGS[locale], { style: 'percent', maximumFractionDigits: 0 }),
    [locale],
  );
  const formatRate = (rate: number | null) => (rate === null ? '—' : percent.format(rate));

  const [stats, setStats] = useState<Stats>({ status: 'loading' });
  // null until the stored preference is read: the switch stays disabled so a late read can never
  // overwrite the user's click.
  const [optIn, setOptIn] = useState<boolean | null>(null);
  const [snapshot, setSnapshot] = useState<DiagnosticSnapshot | null>(null);
  const [snapshotFailed, setSnapshotFailed] = useState(false);
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [description, setDescription] = useState('');
  const [delivery, setDelivery] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const telemetryId = useId();
  const languageId = useId();
  const descriptionId = useId();
  const descriptionHintId = useId();
  const dialogTitleId = useId();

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
    // Unreadable preference ⇒ show the privacy-safe state (off) rather than guessing "on".
    telemetryOptIn
      .getValue()
      .then((value) => setOptIn(value === true))
      .catch(() => setOptIn(false));
  }, [loadStats]);

  // The report opens as a native modal dialog: focus moves inside, Esc closes it and the browser
  // returns focus to "Report a bug". The background stays inert, never trapped without an exit.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!snapshot || !dialog || dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, [snapshot]);

  const resetReport = () => {
    setSnapshot(null);
    setDescription('');
    setDelivery('idle');
    setCopy('idle');
  };

  const toggleTelemetry = async () => {
    if (optIn === null) return;
    const next = !optIn;
    // Firefox: turning it on also needs the browser's data-collection permission, requested inside
    // this click (before any await). Refused ⇒ stays off.
    const firefoxConsent =
      next && isFirefox
        ? requestTechnicalDataConsent(browser.permissions as unknown as PermissionsApi)
        : Promise.resolve(true);
    setOptIn(next);
    try {
      if (!(await firefoxConsent)) throw new Error('data-collection permission refused');
      await telemetryOptIn.setValue(next);
    } catch {
      setOptIn(!next); // keep UI truthful if consent was refused or the write failed
    }
  };

  const prepareReport = async () => {
    setSnapshotFailed(false);
    try {
      const isBrave = 'brave' in navigator;
      setSnapshot(await sendMessage('diagnostics:snapshot', { userAgent: navigator.userAgent, isBrave }));
    } catch {
      setSnapshotFailed(true);
    }
  };

  const sendReport = async () => {
    if (!snapshot) return;
    setDelivery('sending');
    try {
      const trimmed = description.trim();
      const result = await sendMessage('bug-report:send', {
        snapshot,
        ...(trimmed ? { description: trimmed } : {}),
      });
      setDelivery(result.status === 'sent' ? 'sent' : 'failed');
    } catch {
      setDelivery('failed'); // background unreachable: same recovery path as a network error
    }
  };

  const copyAndOpen = async () => {
    if (!snapshot) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2));
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
    await browser.tabs.create({ url: env.WXT_BUG_REPORT_URL });
  };

  const closeReport = () => {
    const dialog = dialogRef.current;
    if (dialog?.open && typeof dialog.close === 'function') dialog.close();
    else resetReport();
  };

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
            className="min-h-11 cursor-pointer rounded-full border border-white/10 px-4 text-sm text-ink-100 hover:bg-white/5"
          >
            {strings.retry}
          </button>
        </div>
      ) : stats.status === 'ready' && stats.data.matches === 0 ? (
        <p className="rounded-2xl border border-dashed border-white/10 p-4 text-sm leading-relaxed text-ink-300">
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

      <div className="flex items-start gap-3 rounded-2xl bg-ink-900 p-3">
        <div className="flex-1">
          <label htmlFor={telemetryId} className="block text-sm font-medium text-ink-100">
            {strings.telemetry}
          </label>
          <p className="mt-0.5 text-xs text-ink-300">{strings.telemetryHint}</p>
        </div>
        <button
          id={telemetryId}
          type="button"
          role="switch"
          aria-checked={optIn === true}
          disabled={optIn === null}
          onClick={() => void toggleTelemetry()}
          className={`relative mt-0.5 h-6 w-10 shrink-0 cursor-pointer rounded-full disabled:cursor-wait transition duration-300 ease-lens ${optIn ? 'bg-lens-600' : 'bg-ink-600'}`}
        >
          <span
            className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-ink-50 shadow transition-transform duration-300 ease-lens ${optIn ? 'translate-x-4' : ''}`}
          />
        </button>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-2xl bg-ink-900 p-3">
        <label htmlFor={languageId} className="text-sm font-medium text-ink-100">
          {strings.language}
        </label>
        <select
          id={languageId}
          value={preference}
          onChange={(event) => setPreference(parsePreference(event.target.value))}
          className="min-h-11 cursor-pointer rounded-xl border border-white/10 bg-ink-800 px-2 text-sm text-ink-50"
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
          privacyUrl={`${env.WXT_SITE_URL}${locale === 'en' ? '' : `/${locale}`}/privacy`}
        />
      )}

      <div className="space-y-2">
        {snapshotFailed && <Notice>{strings.snapshotError}</Notice>}
        <button
          type="button"
          onClick={() => void prepareReport()}
          aria-haspopup="dialog"
          className="min-h-11 w-full cursor-pointer rounded-full border border-white/10 text-sm text-ink-200 transition hover:bg-white/5"
        >
          {strings.reportBug}
        </button>
      </div>

      {snapshot && (
        <dialog
          ref={dialogRef}
          aria-labelledby={dialogTitleId}
          onClose={resetReport}
          className="m-auto w-[calc(100%-1.5rem)] max-w-sm rounded-2xl border border-white/10 bg-ink-950 p-0 text-ink-100 shadow-float backdrop:bg-ink-950/70"
        >
          <section className="space-y-2 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 id={dialogTitleId} className="font-display text-base font-semibold">
                {strings.reportTitle}
              </h2>
              <button
                type="button"
                onClick={closeReport}
                aria-label={strings.close}
                className="grid size-11 cursor-pointer place-items-center rounded-full text-ink-300 hover:bg-white/5 hover:text-ink-50"
              >
                <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
                  <path
                    d="m4 4 8 8M12 4l-8 8"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>
            <h3 className="text-xs font-medium text-ink-300">{strings.snapshotTitle}</h3>
            <pre
              // biome-ignore lint/a11y/noNoninteractiveTabindex: WCAG 2.1.1: scrollable region must be keyboard-scrollable (axe scrollable-region-focusable).
              tabIndex={0}
              className="max-h-32 overflow-auto rounded-xl bg-ink-900 p-3 font-mono text-[0.6875rem] text-ink-200"
            >
              {JSON.stringify(snapshot, null, 2)}
            </pre>
            {delivery === 'sent' ? (
              <p role="status" className="rounded-2xl bg-lens-400/10 p-3 text-sm text-lens-300">
                {strings.sent}
              </p>
            ) : (
              <>
                <label htmlFor={descriptionId} className="block text-xs font-medium text-ink-300">
                  {strings.description}
                </label>
                <textarea
                  id={descriptionId}
                  aria-describedby={descriptionHintId}
                  value={description}
                  maxLength={1000}
                  rows={3}
                  onChange={(event) => setDescription(event.target.value)}
                  className="w-full resize-none rounded-xl border border-white/10 bg-ink-900 p-2 text-sm text-ink-100"
                />
                <p id={descriptionHintId} className="text-[0.6875rem] text-ink-300">
                  {strings.descriptionHint}
                </p>
                {delivery === 'failed' && <Notice>{strings.sendError}</Notice>}
                <button
                  type="button"
                  onClick={() => void sendReport()}
                  disabled={delivery === 'sending'}
                  className="min-h-11 w-full cursor-pointer rounded-full bg-lens-400 text-sm font-semibold text-ink-950 transition hover:bg-lens-300 disabled:cursor-wait disabled:opacity-60"
                >
                  {delivery === 'sending' ? strings.sending : strings.send}
                </button>
              </>
            )}
            {copy === 'failed' && <Notice>{strings.copyError}</Notice>}
            <button
              type="button"
              onClick={() => void copyAndOpen()}
              className="min-h-11 w-full cursor-pointer text-xs text-ink-300 underline-offset-2 hover:text-ink-100 hover:underline"
            >
              {copy === 'copied' ? strings.copied : strings.copyAndOpen}
            </button>
          </section>
        </dialog>
      )}
    </main>
  );
};
