import { useMemo } from 'react';
import { AdminApp } from './AdminApp';
import { HttpAdminApi } from './admin-api';
import { AuthClient } from './auth-client';
import { adminStrings, pickLocale } from './i18n';

interface Props {
  /** Validated build-time configuration, passed in by pages/admin.astro. */
  readonly supabaseUrl: string;
  readonly publishableKey: string;
}

/** Composition root of the admin island: wires the real HTTP adapters to the UI. */
export const AdminIsland = ({ supabaseUrl, publishableKey }: Props) => {
  const locale = pickLocale(globalThis.navigator?.language);
  const { auth, api } = useMemo(() => {
    const authClient = new AuthClient({ supabaseUrl, publishableKey, storage: globalThis.sessionStorage });
    return {
      auth: authClient,
      api: new HttpAdminApi({ supabaseUrl, publishableKey, accessToken: () => authClient.accessToken() }),
    };
  }, [supabaseUrl, publishableKey]);
  return (
    <AdminApp
      auth={auth}
      api={api}
      strings={adminStrings[locale]}
      locale={locale === 'it' ? 'it-IT' : 'en-GB'}
    />
  );
};
