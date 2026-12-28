import {
  type Archetype,
  type Backup,
  countsInStats,
  type Deck,
  type DeckTextAnalysis,
  filterMatches,
  type HistoryFilter,
  type Match,
  matchesToCsv,
  summarizePerformance,
} from '@taplens/shared';
import { interpolate, LOCALE_NAMES, LOCALE_TAGS, LOCALES, type Locale, plural } from '@taplens/shared/i18n';
import { isCustomArchetype, isOtherArchetype } from '@taplens/shared/other-archetype';
import { type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { BugReportApi } from '../../components/BugReport';
import { DeckImportDialog } from '../../components/DeckImportDialog';
import { Select } from '../../components/Select';
import { TelemetrySwitch } from '../../components/TelemetrySwitch';
import type { BuildState } from '../../lib/build-check';
import type { DeckImportInput, DeckImportResult } from '../../lib/decks/deck-service';
import { type LanguagePreference, useLocale } from '../../lib/i18n';
import type { BackupImportResult } from '../../lib/messaging';
import { customArchetypesOf } from '../../lib/metagame/use-archetypes';
import { type ThemePort, useDocumentTheme } from '../../lib/theme';
import { extensionMessages } from '../../locales';
import { type CustomArchetypesApi, CustomArchetypesSection } from './CustomArchetypesSection';
import { type DecksApi, DecksPanel } from './DecksPanel';
import { FilterBar, formatLabel } from './FilterBar';
import { type GuideImportApi, GuideImportPanel } from './GuideImportPanel';
import { type GuidesApi, GuidesPanel } from './GuidesPanel';
import { useHeaderActions } from './HeaderActions';
import { HistoryImport, type HistoryImportApi } from './HistoryImport';
import { type MatchesApi, MatchesView } from './MatchesView';
import { RatingTrend } from './RatingTrend';
import { type About, type AvailableUpdate, Shell, VIEWS, type View } from './Shell';
import { type SideboardTab, SideboardView } from './SideboardView';
import { ThemePicker } from './ThemePicker';
import { WinRateBars, type WinRateRow } from './WinRateBars';

/** Background operations the dashboard needs (typed messages in production, fakes in tests). */
export interface DashboardApi extends GuidesApi, DecksApi, MatchesApi, Pick<GuideImportApi, 'importGuides'> {
  listMatches(): Promise<Match[]>;
  listDecks(): Promise<Deck[]>;
  importDeck(input: DeckImportInput): Promise<DeckImportResult>;
  /** Smart import (optional): what a pasted list says about itself. */
  analyzeDeck?(text: string): Promise<DeckTextAnalysis>;
  exportBackup(): Promise<Backup>;
  importBackup(text: string): Promise<BackupImportResult>;
  /** Import of past matches from the client's history (ADR-0063); absent = not offered. */
  historyImport?: HistoryImportApi;
  /**
   * The player's own opponent deck names (ADR-0055), managed in the Sideboard view; optional: without
   * them, no tab. Read again after a change, so every name on the page follows.
   */
  customArchetypes?: CustomArchetypesApi & {
    list(): Promise<unknown>;
    /** Names an unlisted opponent from an AI import (ADR-0066). */
    addCustomArchetype?: GuideImportApi['addCustomArchetype'];
  };
}

type Load =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; matches: Match[]; decks: Deck[] };

/** Section names of 0.3.0, so old bookmarks and links still land on the right section. */
const LEGACY_VIEWS: Readonly<Record<string, View>> = { guides: 'sideboard', data: 'settings' };

const viewFromHash = (hash: string): View => {
  const name = hash.replace(/^#/, '');
  if ((VIEWS as readonly string[]).includes(name)) return name as View;
  return LEGACY_VIEWS[name] ?? 'overview';
};

const download = (name: string, type: string, content: string) => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};

const card = 'rounded-2xl border border-ink-50/8 bg-ink-900 p-4';
const button =
  'min-h-11 cursor-pointer rounded-full border border-ink-50/12 px-4 text-sm text-ink-100 transition hover:bg-ink-50/5 focus-visible:outline-2 focus-visible:outline-lens-400 disabled:cursor-not-allowed disabled:opacity-60';

export const Dashboard = ({
  api,
  language,
  languages,
  archetypes: loaded = [],
  about,
  theme: themePort,
  account,
  build,
  update,
  bugReport,
}: {
  api: DashboardApi;
  language: LanguagePreference;
  languages: readonly string[];
  /** Archetype catalogue (bundled seed today): names for charts, filters and sideboard guides. */
  archetypes?: readonly Archetype[];
  /** Version and publisher links for the sidebar. */
  about: About;
  /** Persisted colour theme, shared with the popup and the overlay; without it, the default (dark). */
  theme?: ThemePort;
  /**
   * Optional account and sync (ADR-0017), rendered in Settings. Composed in main.tsx behind the build
   * flag, so builds with the flag off carry none of its code.
   */
  account?: (locale: Locale, title: string) => ReactNode;
  /**
   * Is the background the same build as this page (ADR-0037)? Without it, nothing is checked. On a
   * mismatch a banner asks to reload TapLens (or this page) before anything else goes wrong.
   */
  build?: {
    check: () => Promise<BuildState>;
    reloadExtension: () => void;
    reloadPage: () => void;
  };
  /**
   * A newer version the browser holds back while TapLens is busy, with this install's store listing
   * (ADR-0052); composed in main.tsx for Chromium store installs only. Without it, no indicator.
   */
  update?: AvailableUpdate | undefined;
  /**
   * "Report a bug" in the header: the popup's report (snapshot, delivery, support fallback), composed
   * in main.tsx. Without it, only the share action shows.
   */
  bugReport?: (locale: Locale) => BugReportApi;
}) => {
  const { locale, preference, setPreference } = useLocale(language, languages);
  const { theme, setTheme } = useDocumentTheme(themePort);
  const s = extensionMessages[locale].dashboard;
  const popupStrings = extensionMessages[locale].popup;
  const reportApi = useMemo(() => bugReport?.(locale), [bugReport, locale]);
  const header = useHeaderActions({ s, popup: popupStrings, siteUrl: about.siteUrl, bugReport: reportApi });
  const tag = LOCALE_TAGS[locale];
  const percent = useMemo(() => {
    const f = new Intl.NumberFormat(tag, { style: 'percent', maximumFractionDigits: 0 });
    return (rate: number | null) => (rate === null ? '—' : f.format(rate));
  }, [tag]);
  const date = useMemo(
    () => new Intl.DateTimeFormat(tag, { dateStyle: 'medium', timeStyle: 'short' }),
    [tag],
  );

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  // The deck names as read again after a change in the Sideboard view (ADR-0055); null = as loaded.
  const [custom, setCustom] = useState<readonly Archetype[] | null>(null);
  const archetypes = useMemo(
    () => (custom ? [...loaded.filter((a) => !isCustomArchetype(a.id)), ...custom] : loaded),
    [loaded, custom],
  );
  const [buildState, setBuildState] = useState<BuildState>('same');
  useEffect(() => {
    if (!build) return;
    let live = true;
    build
      .check()
      .then((state) => live && setBuildState(state))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [build]);
  /** The deck the Sideboard view opens on (from a deck's detail in Decks). */
  const [sideboardDeck, setSideboardDeck] = useState<string | undefined>(undefined);
  const [sideboardTab, setSideboardTab] = useState<SideboardTab>('guides');
  /** Bumped after an AI import: the Guides tab reads the deck's plans again. */
  const [guidesRevision, setGuidesRevision] = useState(0);
  const [filter, setFilter] = useState<HistoryFilter>({});
  const [view, setView] = useState<View>(() => viewFromHash(globalThis.location?.hash ?? ''));
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusTitle = useRef(false);
  const ids = {
    data: useId(),
    stats: useId(),
    appearance: useId(),
    language: useId(),
    privacy: useId(),
    custom: useId(),
  };

  const refresh = useCallback(async () => {
    try {
      const [matches, decks] = await Promise.all([api.listMatches(), api.listDecks()]);
      setLoad({ status: 'ready', matches, decks });
    } catch {
      setLoad({ status: 'error' });
    }
  }, [api]);

  useEffect(() => {
    document.documentElement.lang = tag;
    document.title = s.title;
  }, [tag, s.title]);
  useEffect(() => {
    void refresh();
    // Back from a game in another tab: show the matches saved meanwhile.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  // Sections are URL fragments: reload, back/forward and links land on the same section.
  useEffect(() => {
    const follow = () => setView(viewFromHash(location.hash));
    window.addEventListener('hashchange', follow);
    window.addEventListener('popstate', follow);
    return () => {
      window.removeEventListener('hashchange', follow);
      window.removeEventListener('popstate', follow);
    };
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on each section change, to announce its title.
  useEffect(() => {
    if (!focusTitle.current) return;
    focusTitle.current = false;
    headingRef.current?.focus();
  }, [view]);
  const navigate = (next: View) => {
    focusTitle.current = true;
    setView(next);
    if (location.hash !== `#${next}`) history.pushState(null, '', `#${next}`);
  };

  const decks = load.status === 'ready' ? load.decks : [];
  const deckName = useMemo(() => new Map(decks.map((d) => [d.id, d.name])), [decks]);
  const all = load.status === 'ready' ? load.matches : [];
  const filtered = useMemo(() => filterMatches(all, filter), [all, filter]);
  // Practice matches against a bot: listed in the history, never counted (ADR-0060).
  const played = useMemo(() => all.filter(countsInStats), [all]);
  /** Stable across renders: the import tab reads the deck's guides again only when the deck changes. */
  const importApi = useMemo((): GuideImportApi => {
    const add = api.customArchetypes?.addCustomArchetype?.bind(api.customArchetypes);
    return {
      listMatchups: (deckId) => api.listMatchups(deckId),
      importGuides: (input) => api.importGuides(input),
      ...(add ? { addCustomArchetype: add } : {}),
    };
  }, [api]);
  const counted = useMemo(() => filtered.filter(countsInStats), [filtered]);
  const summary = useMemo(() => summarizePerformance(counted), [counted]);
  const rows = (
    map: ReadonlyMap<string, WinRateRow['record']>,
    name: (key: string) => string,
  ): WinRateRow[] => [...map].map(([key, record]) => ({ key, name: name(key), record }));

  const exportJson = async () => {
    const backup = await api.exportBackup();
    download(
      `taplens-backup-${backup.exportedAt.slice(0, 10)}.json`,
      'application/json',
      JSON.stringify(backup, null, 2),
    );
  };
  const exportCsv = () =>
    download(
      `taplens-history-${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv',
      matchesToCsv(all, deckName),
    );
  const importJson = async (file: File | undefined) => {
    if (!file) return;
    const result = await api
      .importBackup(await file.text())
      .catch((): BackupImportResult => ({ ok: false, reason: 'storage' }));
    if (fileRef.current) fileRef.current.value = '';
    if (result.ok) {
      setNotice({
        tone: 'ok',
        text: interpolate(s.importDone, {
          matches: String(result.matches),
          decks: String(result.decks),
          guides: String(result.guides),
          skipped: String(result.skipped),
        }),
      });
      await refresh();
    } else
      setNotice({ tone: 'error', text: result.reason === 'storage' ? s.importStorageError : s.importError });
  };

  const titles: Record<View, [string, string]> = {
    overview: [s.navOverview, s.overviewHint],
    matches: [s.navMatches, s.matchesHint],
    decks: [s.navDecks, s.decksHint],
    sideboard: [s.navSideboard, api.customArchetypes ? s.sideboardHint : s.guidesHint],
    settings: [s.navSettings, s.settingsHint],
  };
  const status =
    load.status === 'ready'
      ? {
          tone: 'ok' as const,
          text: plural(locale, all.length, { one: s.storageReadyOne, other: s.storageReady }),
        }
      : load.status === 'error'
        ? { tone: 'error' as const, text: s.storageError }
        : { tone: 'busy' as const, text: s.storageLoading };

  // Secondary on purpose: decks are catalogued from play (and synced from the game client, ADR-0022);
  // a pasted list is the fallback, not the main way in.
  const importCta = (
    <button type="button" aria-haspopup="dialog" className={button} onClick={() => setImporting(true)}>
      {s.importDeck}
    </button>
  );
  const empty = (
    <div className={`${card} space-y-4 border-dashed p-6`}>
      <p className="text-ink-200">{s.empty}</p>
      <p className="text-sm text-ink-300">{s.importDeckHint}</p>
      {importCta}
    </div>
  );
  const filters = (
    <FilterBar
      s={s}
      filter={filter}
      onChange={setFilter}
      decks={decks}
      matches={all}
      archetypes={archetypes}
    />
  );

  // Settings stay reachable even when the history cannot be loaded (theme, language, restore).
  const settings = () => (
    <div className="max-w-4xl space-y-4">
      <section aria-labelledby={ids.appearance} className={`${card} space-y-3`}>
        <h2 id={ids.appearance} className="font-display text-base font-semibold text-ink-50">
          {s.settingsAppearance}
        </h2>
        <p className="text-sm text-ink-300">{s.themeEverywhere}</p>
        <ThemePicker s={s} theme={theme} onChange={setTheme} />
      </section>
      <section aria-labelledby={ids.language} className={`${card} space-y-3`}>
        <h2 id={ids.language} className="font-display text-base font-semibold text-ink-50">
          {s.language}
        </h2>
        <Select
          label={s.language}
          hideLabel
          className="w-full max-w-xs"
          value={preference}
          onChange={setPreference}
          options={[
            { value: 'auto', label: s.languageAuto },
            ...LOCALES.map((l) => ({ value: l, label: LOCALE_NAMES[l], lang: LOCALE_TAGS[l] })),
          ]}
        />
      </section>
      <section aria-labelledby={ids.privacy} className={`${card} space-y-3`}>
        <h2 id={ids.privacy} className="font-display text-base font-semibold text-ink-50">
          {s.settingsPrivacy}
        </h2>
        <TelemetrySwitch label={popupStrings.telemetry} hint={popupStrings.telemetryHint} />
      </section>
      {account?.(locale, popupStrings.account)}
      <section aria-labelledby={ids.data} className={`${card} space-y-3`}>
        <h2 id={ids.data} className="font-display text-base font-semibold text-ink-50">
          {s.data}
        </h2>
        <p className="text-sm text-ink-300">{s.localOnly}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => void exportJson()}>
            {s.exportJson}
          </button>
          <button type="button" className={button} disabled={all.length === 0} onClick={exportCsv}>
            {s.exportCsv}
          </button>
          <label
            className={`${button} inline-flex items-center focus-within:outline-2 focus-within:outline-lens-400`}
          >
            {s.importJson}
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(e) => void importJson(e.target.files?.[0])}
            />
          </label>
        </div>
        {api.historyImport && <HistoryImport s={s} api={api.historyImport} onImported={refresh} />}
        {notice && (
          <p
            role={notice.tone === 'ok' ? 'status' : 'alert'}
            className={notice.tone === 'ok' ? 'text-sm text-lens-300' : 'text-sm text-ink-100'}
          >
            {notice.text}
          </p>
        )}
      </section>
    </div>
  );

  const content = () => {
    if (view === 'settings') return settings();
    if (load.status === 'error')
      return (
        <div
          role="alert"
          className="space-y-3 rounded-2xl border border-warn-400/40 bg-warn-400/10 p-4 text-sm"
        >
          <p>{s.loadError}</p>
          <button type="button" className={button} onClick={() => void refresh()}>
            {s.retry}
          </button>
        </div>
      );
    if (load.status === 'loading')
      return (
        <p role="status" className="text-sm text-ink-300">
          {s.storageLoading}
        </p>
      );
    switch (view) {
      case 'overview':
        if (all.length === 0) return empty;
        return (
          <>
            {filters}
            <section aria-labelledby={ids.stats}>
              <h2 id={ids.stats} className="sr-only">
                {s.navOverview}
              </h2>
              <dl className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
                {[
                  [s.statMatches, String(counted.length)],
                  [s.statWinRate, percent(summary.matches.winRate)],
                  [s.statPlay, percent(summary.onThePlay.winRate)],
                  [s.statDraw, percent(summary.onTheDraw.winRate)],
                ].map(([label, value]) => (
                  <div key={label} className={card}>
                    <dt className="text-xs tracking-wide text-ink-300 uppercase">{label}</dt>
                    <dd className="mt-1 font-display text-3xl font-semibold tabular-nums text-ink-50">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
            <RatingTrend s={s} locale={locale} matches={filtered} />
            <div className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
              <WinRateBars
                title={s.byDeck}
                strings={s}
                locale={locale}
                percent={percent}
                rows={rows(summary.byDeck, (k) => (k === 'unassigned' ? s.noDeck : (deckName.get(k) ?? k)))}
              />
              <WinRateBars
                title={s.byFormat}
                strings={s}
                locale={locale}
                percent={percent}
                rows={rows(summary.byFormat, formatLabel)}
              />
              <WinRateBars
                title={s.byArchetype}
                strings={s}
                locale={locale}
                percent={percent}
                rows={rows(summary.byOpponentArchetype, (k) =>
                  k === 'unassigned'
                    ? s.unknownArchetype
                    : isOtherArchetype(k)
                      ? s.otherArchetype
                      : (archetypes.find((a) => a.id === k)?.name ?? k),
                )}
              />
            </div>
          </>
        );
      case 'matches':
        if (all.length === 0) return empty;
        return (
          <>
            {filters}
            <MatchesView
              s={s}
              locale={locale}
              matches={filtered}
              history={all}
              decks={decks}
              api={api}
              onChanged={refresh}
              date={date}
            />
          </>
        );
      case 'decks':
        return (
          <>
            <div className={`${card} flex flex-wrap items-center justify-between gap-4`}>
              <p className="max-w-prose text-sm text-ink-300">{s.importDeckHint}</p>
              {importCta}
            </div>
            {notice?.tone === 'ok' && view === 'decks' && (
              <p role="status" className="text-sm text-lens-300">
                {notice.text}
              </p>
            )}
            <DecksPanel
              strings={s}
              locale={locale}
              decks={decks}
              matches={played}
              archetypes={archetypes}
              percent={percent}
              api={api}
              onChanged={refresh}
              formatDate={(d) => new Intl.DateTimeFormat(tag, { dateStyle: 'medium' }).format(d)}
              pdf={{
                publisher: about.companyName,
                publisherUrl: about.companyUrl,
                formatDate: (d) => new Intl.DateTimeFormat(tag, { dateStyle: 'long' }).format(d),
              }}
              onOpenGuide={(deckId) => {
                setSideboardDeck(deckId);
                setSideboardTab('guides');
                navigate('sideboard');
              }}
            />
          </>
        );
      case 'sideboard':
        return (
          <SideboardView
            s={s}
            tab={sideboardTab}
            onTab={setSideboardTab}
            guides={
              <GuidesPanel
                strings={s}
                decks={decks}
                matches={played}
                archetypes={archetypes}
                publisher={about.companyName}
                publisherUrl={about.companyUrl}
                {...(sideboardDeck ? { initialDeckId: sideboardDeck } : {})}
                api={api}
                revision={guidesRevision}
                formatDate={(d) => new Intl.DateTimeFormat(tag, { dateStyle: 'long' }).format(d)}
              />
            }
            ai={
              <GuideImportPanel
                s={s}
                locale={locale}
                decks={decks}
                matches={played}
                archetypes={archetypes}
                {...(sideboardDeck ? { initialDeckId: sideboardDeck } : {})}
                api={importApi}
                onImported={async (createdNames) => {
                  setGuidesRevision((n) => n + 1);
                  if (!createdNames) return;
                  const list = await api.customArchetypes?.list().catch(() => null);
                  if (list) setCustom(customArchetypesOf(list));
                }}
                onOpenGuides={() => setSideboardTab('guides')}
              />
            }
            names={
              api.customArchetypes ? (
                <CustomArchetypesSection
                  s={s}
                  locale={locale}
                  headingId={ids.custom}
                  archetypes={archetypes}
                  matches={all}
                  api={api.customArchetypes}
                  onChanged={async () => {
                    const list = await api.customArchetypes?.list().catch(() => null);
                    if (list) setCustom(customArchetypesOf(list));
                    await refresh();
                  }}
                />
              ) : null
            }
          />
        );
    }
  };

  const [title, subtitle] = titles[view];
  return (
    <Shell
      s={s}
      view={view}
      onNavigate={navigate}
      about={about}
      update={update}
      locale={locale}
      title={title}
      subtitle={subtitle}
      status={status}
      headingRef={headingRef}
      actions={header.actions}
    >
      {buildState === 'background-stale' || buildState === 'page-stale' ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warn-400/40 bg-warn-400/10 p-4 text-sm text-ink-50"
        >
          <p className="max-w-prose">{buildState === 'background-stale' ? s.staleBackground : s.stalePage}</p>
          <button
            type="button"
            className={button}
            onClick={() =>
              buildState === 'background-stale' ? build?.reloadExtension() : build?.reloadPage()
            }
          >
            {buildState === 'background-stale' ? s.reloadExtension : s.reloadPage}
          </button>
        </div>
      ) : null}
      {header.feedback}
      {content()}
      {importing && (
        <DeckImportDialog
          strings={popupStrings}
          archetypes={archetypes}
          onImport={(input) => api.importDeck(input)}
          {...(api.analyzeDeck ? { onAnalyze: api.analyzeDeck.bind(api) } : {})}
          onImported={async (deck) => {
            setNotice({ tone: 'ok', text: interpolate(s.deckImported, { name: deck.name }) });
            await refresh();
            if (view !== 'decks') navigate('decks');
          }}
          onClose={() => setImporting(false)}
        />
      )}
      {header.dialog}
    </Shell>
  );
};
