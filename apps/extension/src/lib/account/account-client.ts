import { browser } from 'wxt/browser';
import type { AccountApi } from '../../entrypoints/popup/AccountPanel';
import { sendMessage } from '../messaging';
import { isFirefox } from '../platform';
import { type PermissionsApi, requestAccountDataConsent } from '../telemetry/firefox-consent';

/** Account operations (ADR-0017) for the popup and the dashboard: typed messages to the background. */
export const accountApi: AccountApi = {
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
