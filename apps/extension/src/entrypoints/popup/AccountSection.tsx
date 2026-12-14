import type { Locale } from '@taplens/shared/i18n';
import { type ComponentType, lazy, Suspense, useState } from 'react';
import type { AccountApi } from './AccountPanel';

type PanelProps = { api: AccountApi; locale: Locale; privacyUrl: string };
let panel: ComponentType<PanelProps> | undefined;

/**
 * The account UI and its strings, fetched only when the section is first opened (own chunk).
 * Created on first use, not at module load: the module has no side effects, so a build with the
 * account flag off (App renders nothing) drops it together with the dynamic import.
 */
const accountPanel = () =>
  (panel ??= lazy(() => import('./AccountPanel').then((m) => ({ default: m.AccountPanel }))));

/**
 * Optional account + cloud sync (ADR-0017), shown only when the build flag is on. Closed by default
 * (progressive disclosure): until the player opens it, neither the panel code nor its strings are
 * loaded and the background is not asked for the account status.
 */
export const AccountSection = ({
  api,
  locale,
  privacyUrl,
  title,
}: {
  api: AccountApi;
  locale: Locale;
  privacyUrl: string;
  title: string;
}) => {
  const [opened, setOpened] = useState(false);
  const Panel = accountPanel();
  return (
    <details
      className="group rounded-2xl bg-ink-900 p-3"
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
      }}
    >
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-ink-100">
        {title}
      </summary>
      {/* Kept mounted once opened: closing the section never loses a half-typed e-mail or code. */}
      {opened && (
        <Suspense fallback={null}>
          <Panel api={api} locale={locale} privacyUrl={privacyUrl} />
        </Suspense>
      )}
    </details>
  );
};
