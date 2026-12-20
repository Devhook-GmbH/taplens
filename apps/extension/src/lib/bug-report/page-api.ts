import type { Locale } from '@taplens/shared/i18n';
import { browser } from 'wxt/browser';
import type { BugReportApi } from '../../components/BugReport';
import { env } from '../env';
import { sendMessage } from '../messaging';
import { sitePageUrl } from '../site-links';

/**
 * The bug report as every extension page sends it: snapshot and delivery in the background (the
 * existing `diagnostics:snapshot` / `bug-report:send` channel), the e-mail fallback on the site.
 */
export const bugReportApi = (locale: Locale): BugReportApi => ({
  snapshot: () =>
    sendMessage('diagnostics:snapshot', { userAgent: navigator.userAgent, isBrave: 'brave' in navigator }),
  send: (report) => sendMessage('bug-report:send', report),
  openSupport: () => browser.tabs.create({ url: sitePageUrl(env.WXT_SITE_URL, locale, '/support') }),
});
