import '../lib/zod-jitless';
import { LOCALE_TAGS, resolveLocale } from '@taplens/shared/i18n';
import { useEffect, useMemo } from 'react';
import { LOCALE_STORAGE_KEY } from '../lib/locale-redirect';
import { AdminApp } from './AdminApp';
import { HttpAdminApi } from './admin-api';
import { AuthClient } from './auth-client';
import { adminStrings } from './i18n';

interface Props {
  /** Validated build-time configuration, passed in by pages/admin.astro. */
  readonly supabaseUrl: string;
  readonly publishableKey: string;
}

const storedPreference = (): string | null => {
  try {
    return globalThis.localStorage?.getItem(LOCALE_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
};

/** Composition root of the admin island: wires the real HTTP adapters to the UI. */
export const AdminIsland = ({ supabaseUrl, publishableKey }: Props) => {
  // Same language as the public site: explicit choice from the switcher, else the browser, else English.
  const locale = resolveLocale(storedPreference(), globalThis.navigator?.languages ?? []);
  useEffect(() => {
    document.documentElement.lang = LOCALE_TAGS[locale];
  }, [locale]);
  const { auth, api } = useMemo(() => {
    const authClient = new AuthClient({ supabaseUrl, publishableKey, storage: globalThis.sessionStorage });
    return {
      auth: authClient,
      api: new HttpAdminApi({ supabaseUrl, publishableKey, accessToken: () => authClient.accessToken() }),
    };
  }, [supabaseUrl, publishableKey]);
  return <AdminApp auth={auth} api={api} strings={adminStrings[locale]} locale={LOCALE_TAGS[locale]} />;
};
