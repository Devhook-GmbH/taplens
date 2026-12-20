import { interpolate } from '@taplens/shared/i18n';
import { useEffect, useState } from 'react';
import { type BugReportApi, useBugReport } from '../../components/BugReport';
import type { ExtensionMessages } from '../../locales';

type Strings = ExtensionMessages['dashboard'];
type PopupStrings = ExtensionMessages['popup'];

/** Round 44px icon buttons, the header's quiet secondary actions (same look as the menu button). */
const round =
  'grid size-11 cursor-pointer place-items-center rounded-full border border-ink-50/12 text-ink-200 hover:bg-ink-50/5 hover:text-ink-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lens-400';

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 16 16" className="size-4 shrink-0" aria-hidden="true">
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

const SHARE_ICON = 'M8 2v8M5.5 4.5 8 2l2.5 2.5M5 7H3.5v6.5h9V7H11';
const BUG_ICON =
  'M6 4.5a2 2 0 0 1 4 0M5 6.5h6V10a3 3 0 0 1-6 0zM8 6.5V13M2.5 8.5H5M11 8.5h2.5M3 5l2 1.5M13 5l-2 1.5M3 13l2.2-1.5M13 13l-2.2-1.5';

/** How long the "Link copied" confirmation stays on screen. */
const FEEDBACK_MS = 2500;

type Shared = 'idle' | 'copied' | 'failed';

/**
 * Share the public site: the browser's share sheet where there is one, otherwise the link on the
 * clipboard, confirmed in a live region. A cancelled share sheet is not an error.
 */
const useShareSite = (url: string, title: string, text: string) => {
  const [shared, setShared] = useState<Shared>('idle');
  useEffect(() => {
    if (shared !== 'copied') return;
    const timer = setTimeout(() => setShared('idle'), FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [shared]);

  const share = async () => {
    const data = { title, text, url };
    if (typeof navigator.share === 'function' && navigator.canShare?.(data) !== false) {
      try {
        await navigator.share(data);
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        // Share sheet unavailable here (permissions policy, no target): fall back to the clipboard.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShared('copied');
    } catch {
      setShared('failed');
    }
  };
  return { shared, share: () => void share() };
};

/**
 * The dashboard header's secondary actions: share TapLens and "Report a bug" (the popup's report,
 * same snapshot, same channel). Icons only, each with a name and a tooltip; feedback below the header.
 */
export const useHeaderActions = ({
  s,
  popup,
  siteUrl,
  bugReport,
}: {
  s: Strings;
  popup: PopupStrings;
  siteUrl: string;
  bugReport: BugReportApi | undefined;
}) => {
  const { shared, share } = useShareSite(siteUrl, 'TapLens', s.shareSiteText);
  const report = useBugReport(popup, bugReport ?? NO_BUG_REPORT);

  const actions = (
    <>
      <button type="button" onClick={share} aria-label={s.shareSite} title={s.shareSite} className={round}>
        <Icon d={SHARE_ICON} />
      </button>
      {bugReport && (
        <button
          type="button"
          onClick={report.open}
          aria-haspopup="dialog"
          aria-label={popup.reportBug}
          title={popup.reportBug}
          className={round}
        >
          <Icon d={BUG_ICON} />
        </button>
      )}
    </>
  );

  // Rendered only with something to say, like the page's other notices (one status region at a time).
  const feedback = (
    <>
      {shared === 'copied' && (
        <p role="status" className="text-sm text-lens-300">
          {s.shareSiteCopied}
        </p>
      )}
      {shared === 'failed' && (
        <p role="alert" className="text-sm text-ink-100">
          {interpolate(s.shareSiteError, { url: siteUrl })}
        </p>
      )}
      {report.failure}
    </>
  );

  return { actions, feedback, dialog: report.dialog };
};

const unavailable = () => Promise.reject(new Error('bug report not wired'));
const NO_BUG_REPORT: BugReportApi = { snapshot: unavailable, send: unavailable, openSupport: unavailable };
