import '../../lib/zod-jitless';
import '../../styles/pages.css';
import type { Locale } from '@taplens/shared/i18n';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { browser } from 'wxt/browser';
import { accountApi } from '../../lib/account/account-client';
import { bugReportApi } from '../../lib/bug-report/page-api';
import { checkBackgroundBuild } from '../../lib/build-check';
import { ACCOUNT_SYNC, BUILD_ID, env } from '../../lib/env';
import { browserLanguages, type LanguagePreference } from '../../lib/i18n';
import { sendMessage } from '../../lib/messaging';
import { useCatalogueArchetypes } from '../../lib/metagame/use-archetypes';
import { isFirefox } from '../../lib/platform';
import { localePreference, pendingUpdateVersion, themePreference } from '../../lib/settings';
import { storeListingUrl } from '../../lib/update/available-update';
import { useAvailableUpdate } from '../../lib/update/use-available-update';
import { AccountSection } from '../popup/AccountSection';
import { Dashboard, type DashboardApi } from './Dashboard';
import type { AvailableUpdate } from './Shell';

/** Extension page: app shell with history, charts, decks, sideboard guides and settings. Data only via the background. */
const api: DashboardApi = {
  listMatches: () => sendMessage('matches:list'),
  listDecks: () => sendMessage('deck:list'),
  importDeck: (input) => sendMessage('deck:import', input),
  analyzeDeck: (text) => sendMessage('deck:analyze', text),
  deleteMatch: (id) => sendMessage('match:delete', id),
  exportBackup: () => sendMessage('backup:export'),
  importBackup: (text) => sendMessage('backup:import', text),
  listMatchups: (deckId) => sendMessage('sideboard:matchups', deckId),
  saveGuide: (input) => sendMessage('guide:save', input),
  deleteGuide: (id) => sendMessage('guide:delete', id),
  importGuides: (input) => sendMessage('guide:import', input),
  setMatchFormat: (input) => sendMessage('match:set-format', input),
  setMatchDeck: (input) => sendMessage('match:set-deck', input),
  setMatchNote: (input) => sendMessage('match:set-note', input),
  renameDeck: (input) => sendMessage('deck:rename', input),
  setDeckFormat: (input) => sendMessage('deck:set-format', input),
  mergeDecks: (input) => sendMessage('deck:merge', input),
  assignDeck: (input) => sendMessage('matches:assign-deck', input),
  landTypes: () => sendMessage('cards:land-types', undefined),
  historyImport: {
    start: () => sendMessage('history:start', undefined),
    stop: () => sendMessage('history:stop', undefined),
    status: () => sendMessage('history:status', undefined),
  },
  customArchetypes: {
    list: () => sendMessage('archetypes:custom', undefined),
    addCustomArchetype: (input) => sendMessage('archetypes:add-custom', input),
    renameCustomArchetype: (input) => sendMessage('archetypes:rename-custom', input),
    deleteCustomArchetype: (id) => sendMessage('archetypes:delete-custom', id),
  },
  setRevisionRemoved: (input) => sendMessage('deck:revision-set-removed', input),
};

/** Same build as the background? (ADR-0037) Reloading the extension restarts it; this tab closes. */
const build = {
  check: () => checkBackgroundBuild(() => sendMessage('runtime:build', undefined), BUILD_ID),
  reloadExtension: () => browser.runtime.reload(),
  reloadPage: () => location.reload(),
};

const loadCatalogue = () => sendMessage('metagame:catalogue', undefined);
const loadCustomArchetypes = () => sendMessage('archetypes:custom', undefined);
const languages = browserLanguages(() => browser.i18n.getUILanguage());
const about = {
  version: browser.runtime.getManifest().version,
  siteUrl: env.WXT_SITE_URL,
  companyName: env.WXT_COMPANY_NAME,
  companyUrl: env.WXT_COMPANY_URL,
};

/**
 * A held-back store update (ADR-0052): only Chromium installs from a known store get a listing, and
 * so the indicator. Firefox builds drop all of it at build time (no listener there, see background).
 */
const listingUrl = isFirefox ? null : storeListingUrl(browser.runtime.getManifest(), browser.runtime.id);

/** Optional account (ADR-0017): a build-time constant, so builds with the flag off drop the panel. */
const account = ACCOUNT_SYNC
  ? (locale: Locale, title: string) => (
      <AccountSection
        api={accountApi}
        locale={locale}
        title={title}
        privacyUrl={`${env.WXT_SITE_URL}${locale === 'en' ? '' : `/${locale}`}/privacy`}
      />
    )
  : undefined;

const usePendingUpdate = (): AvailableUpdate | undefined => {
  const version = useAvailableUpdate(pendingUpdateVersion, about.version);
  return listingUrl && version ? { version, url: listingUrl } : undefined;
};
const noUpdate = (): undefined => undefined;
/** A build-time choice, the same on every render (rules of hooks hold). */
const useUpdate = listingUrl ? usePendingUpdate : noUpdate;

const Page = () => (
  <Dashboard
    api={api}
    archetypes={useCatalogueArchetypes(loadCatalogue, loadCustomArchetypes)}
    language={localePreference as LanguagePreference}
    languages={languages}
    about={about}
    build={build}
    theme={themePreference}
    {...(account ? { account } : {})}
    update={useUpdate()}
    bugReport={bugReportApi}
  />
);

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(
    <StrictMode>
      <Page />
    </StrictMode>,
  );
}
