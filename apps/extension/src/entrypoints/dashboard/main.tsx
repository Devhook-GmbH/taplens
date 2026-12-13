import '../../lib/zod-jitless';
import '../../styles/pages.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { browser } from 'wxt/browser';
import { seedArchetypes } from '../../lib/archetypes/seed';
import { browserLanguages, type LanguagePreference } from '../../lib/i18n';
import { sendMessage } from '../../lib/messaging';
import { localePreference } from '../../lib/settings';
import { Dashboard, type DashboardApi } from './Dashboard';

/** Extension page (Step 3): history, charts and local backup. Data only via the background. */
const api: DashboardApi = {
  listMatches: () => sendMessage('matches:list'),
  listDecks: () => sendMessage('deck:list'),
  deleteMatch: (id) => sendMessage('match:delete', id),
  exportBackup: () => sendMessage('backup:export'),
  importBackup: (text) => sendMessage('backup:import', text),
  listGuides: (deckId) => sendMessage('guides:list', deckId),
  saveGuide: (input) => sendMessage('guide:save', input),
  deleteGuide: (id) => sendMessage('guide:delete', id),
};

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(
    <StrictMode>
      <Dashboard
        api={api}
        archetypes={seedArchetypes}
        language={localePreference as LanguagePreference}
        languages={browserLanguages(() => browser.i18n.getUILanguage())}
      />
    </StrictMode>,
  );
}
