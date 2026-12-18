import { type FormEvent, useCallback, useId, useMemo, useState } from 'react';
import type { AdminApi } from './admin-api';
import type { AdminSession, SignInResult } from './auth-client';
import { BugReportsPanel } from './BugReportsPanel';
import { formatters } from './format';
import type { AdminStrings } from './i18n';
import { OverviewPanel } from './OverviewPanel';
import { Button, Notice } from './ui';

/** Authentication port (implemented by AuthClient; substituted in tests). */
export interface AdminAuth {
  session(): Pick<AdminSession, 'email' | 'role'> | null;
  signIn(email: string, password: string): Promise<SignInResult>;
  signOut(): Promise<void>;
}

type View =
  | { readonly kind: 'signed-out'; readonly expired: boolean }
  | { readonly kind: 'signed-in'; readonly email: string | null }
  | { readonly kind: 'forbidden' };

interface Props {
  readonly auth: AdminAuth;
  readonly api: AdminApi;
  readonly strings: AdminStrings;
  readonly locale: string;
}

const SignInForm = ({
  auth,
  strings,
  expired,
  onSignedIn,
}: {
  auth: AdminAuth;
  strings: AdminStrings;
  expired: boolean;
  onSignedIn: (session: Pick<AdminSession, 'email' | 'role'>) => void;
}) => {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const emailId = useId();
  const passwordId = useId();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    const result = await auth.signIn(
      String(data.get('email') ?? '').trim(),
      String(data.get('password') ?? ''),
    );
    setPending(false);
    if (result.ok) onSignedIn(result.session);
    else
      setError(result.reason === 'invalid-credentials' ? strings.invalidCredentials : strings.signInFailed);
  };

  return (
    <section aria-labelledby="sign-in-title" className="mx-auto max-w-sm space-y-6 pt-12">
      <div>
        <h1 id="sign-in-title" className="font-display text-3xl font-semibold tracking-tight text-ink-50">
          {strings.signInTitle}
        </h1>
        <p className="mt-2 text-sm text-ink-300">{strings.signInLede}</p>
      </div>
      {expired && !error && <Notice tone="info">{strings.sessionExpired}</Notice>}
      {error && <Notice>{error}</Notice>}
      <form onSubmit={(event) => void submit(event)} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor={emailId} className="block text-sm text-ink-200">
            {strings.email}
          </label>
          <input
            id={emailId}
            name="email"
            type="email"
            autoComplete="username"
            required
            className="w-full rounded-xl border border-white/10 bg-ink-900 px-3 py-2 text-ink-50"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor={passwordId} className="block text-sm text-ink-200">
            {strings.password}
          </label>
          <input
            id={passwordId}
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="w-full rounded-xl border border-white/10 bg-ink-900 px-3 py-2 text-ink-50"
          />
        </div>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? strings.signingIn : strings.signIn}
        </Button>
      </form>
    </section>
  );
};

/**
 * An account without the admin role never mounts the dashboard, not even its empty frame: it is told
 * at once that it is not authorised. The role is only a hint to deny early; with it, the server still
 * decides (403 ⇒ `forbidden`), so an account missing from ADMIN_EMAILS sees no data either.
 */
const viewFor = (session: Pick<AdminSession, 'email' | 'role'>): View =>
  session.role === 'admin' ? { kind: 'signed-in', email: session.email } : { kind: 'forbidden' };

export const AdminApp = ({ auth, api, strings, locale }: Props) => {
  const fmt = useMemo(() => formatters(locale), [locale]);
  const [view, setView] = useState<View>(() => {
    const session = auth.session();
    return session ? viewFor(session) : { kind: 'signed-out', expired: false };
  });
  const [refreshKey, setRefreshKey] = useState(0);

  const onAuthFailure = useCallback(
    (reason: 'unauthenticated' | 'forbidden') => {
      if (reason === 'forbidden') {
        setView({ kind: 'forbidden' });
        return;
      }
      void auth.signOut();
      setView({ kind: 'signed-out', expired: true });
    },
    [auth],
  );

  const signOut = async () => {
    await auth.signOut();
    setView({ kind: 'signed-out', expired: false });
  };

  if (view.kind === 'signed-out') {
    return (
      <SignInForm
        auth={auth}
        strings={strings}
        expired={view.expired}
        onSignedIn={(session) => setView(viewFor(session))}
      />
    );
  }

  const header = (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/6 pb-5">
      <h1 className="font-display text-xl font-semibold tracking-tight text-ink-50">{strings.title}</h1>
      <div className="flex items-center gap-3">
        {view.kind === 'signed-in' && view.email && (
          <span className="text-sm text-ink-400">{view.email}</span>
        )}
        <Button onClick={() => void signOut()}>{strings.signOut}</Button>
      </div>
    </header>
  );

  if (view.kind === 'forbidden') {
    return (
      <div className="space-y-8">
        {header}
        <section aria-labelledby="forbidden-title" className="max-w-lg space-y-2">
          <h2 id="forbidden-title" className="font-display text-2xl font-semibold text-ink-50">
            {strings.forbiddenTitle}
          </h2>
          <p className="text-ink-300">{strings.forbiddenBody}</p>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-12">
      {header}
      <OverviewPanel
        api={api}
        strings={strings}
        fmt={fmt}
        refreshKey={refreshKey}
        onAuthFailure={onAuthFailure}
      />
      <BugReportsPanel
        api={api}
        strings={strings}
        fmt={fmt}
        onAuthFailure={onAuthFailure}
        onChanged={() => setRefreshKey((n) => n + 1)}
      />
    </div>
  );
};
