import '../../lib/zod-jitless';
import '../../styles/pages.css';
import type { Locale } from '@taplens/shared/i18n';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { browser } from 'wxt/browser';
import { accountApi } from '../../lib/account/account-client';
import { checkBackgroundBuild } from '../../lib/build-check';
import { ACCOUNT_SYNC, BUILD_ID, env } from '../../lib/env';
import { browserLanguages, type LanguagePreference } from '../../lib/i18n';
import { sendMessage } from '../../lib/messaging';
import { useCatalogueArchetypes } from '../../lib/metagame/use-archetypes';
import { localePreference, themePreference } from '../../lib/settings';
import { AccountSection } from '../popup/AccountSection';
import { Dashboard, type DashboardApi } from './Dashboard';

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
  setMatchFormat: (input) => sendMessage('match:set-format', input),
  setMatchDeck: (input) => sendMessage('match:set-deck', input),
  setMatchNote: (input) => sendMessage('match:set-note', input),
  renameDeck: (input) => sendMessage('deck:rename', input),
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
