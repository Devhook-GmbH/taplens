import '../../lib/zod-jitless';
import '../../styles/pages.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { browser } from 'wxt/browser';
import { env } from '../../lib/env';
import { browserLanguages, type LanguagePreference } from '../../lib/i18n';
import { sendMessage } from '../../lib/messaging';
import { useCatalogueArchetypes } from '../../lib/metagame/use-archetypes';
import { dashboardTheme, localePreference } from '../../lib/settings';
import { Dashboard, type DashboardApi } from './Dashboard';

/** Extension page: app shell with history, charts, decks, guides and backup. Data only via the background. */
const api: DashboardApi = {
  listMatches: () => sendMessage('matches:list'),
  listDecks: () => sendMessage('deck:list'),
  importDeck: (input) => sendMessage('deck:import', input),
  deleteMatch: (id) => sendMessage('match:delete', id),
  exportBackup: () => sendMessage('backup:export'),
  importBackup: (text) => sendMessage('backup:import', text),
  listGuides: (deckId) => sendMessage('guides:list', deckId),
  saveGuide: (input) => sendMessage('guide:save', input),
  deleteGuide: (id) => sendMessage('guide:delete', id),
  setMatchFormat: (input) => sendMessage('match:set-format', input),
  setMatchDeck: (input) => sendMessage('match:set-deck', input),
  renameDeck: (input) => sendMessage('deck:rename', input),
  setRevisionRemoved: (input) => sendMessage('deck:revision-set-removed', input),
};

const loadCatalogue = () => sendMessage('metagame:catalogue', undefined);
const languages = browserLanguages(() => browser.i18n.getUILanguage());
const about = {
  version: browser.runtime.getManifest().version,
  siteUrl: env.WXT_SITE_URL,
  companyName: env.WXT_COMPANY_NAME,
  companyUrl: env.WXT_COMPANY_URL,
};

const Page = () => (
  <Dashboard
    api={api}
    archetypes={useCatalogueArchetypes(loadCatalogue)}
    language={localePreference as LanguagePreference}
    languages={languages}
    about={about}
    theme={dashboardTheme}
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
