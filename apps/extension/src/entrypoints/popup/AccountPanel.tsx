import { interpolate, LOCALE_TAGS, type Locale } from '@taplens/shared/i18n';
import { type FormEvent, useCallback, useEffect, useId, useState } from 'react';
import type {
  AccountStatus,
  DeleteResult,
  RequestCodeResult,
  SyncResult,
  VerifyResult,
} from '../../lib/account/account-service';
import { accountMessages } from '../../locales/account';

/** Account operations (background messages in production, fakes in tests). */
export interface AccountApi {
  status(): Promise<AccountStatus>;
  requestCode(email: string): Promise<RequestCodeResult>;
  verify(email: string, code: string): Promise<VerifyResult>;
  sync(): Promise<SyncResult>;
  signOut(): Promise<void>;
  remove(): Promise<DeleteResult>;
  /** Asks Firefox for the account data-collection permission; must run inside the click. */
  consent(): Promise<boolean>;
}

type Problem =
  | 'accountInvalidEmail'
  | 'accountInvalidCode'
  | 'accountRateLimited'
  | 'accountNoConsent'
  | 'accountFailed'
  | 'accountDeleted';

const PROBLEM: Partial<Record<RequestCodeResult | VerifyResult, Problem>> = {
  'invalid-email': 'accountInvalidEmail',
  'invalid-code': 'accountInvalidCode',
  'rate-limited': 'accountRateLimited',
  'no-consent': 'accountNoConsent',
  failed: 'accountFailed',
};

const button =
  'min-h-11 cursor-pointer rounded-full px-4 text-sm font-medium transition disabled:cursor-wait disabled:opacity-60';
const input =
  'min-h-11 w-full rounded-xl border border-white/10 bg-ink-800 px-3 text-sm text-ink-50 placeholder:text-ink-400';

/**
 * Optional free account + cloud sync (Step 6, ADR-0017), shown only when the build flag is on.
 * Sign-in = e-mail + 6-digit code typed here (no redirect, no tab permission).
 */
export const AccountPanel = ({
  api,
  locale,
  privacyUrl,
}: {
  api: AccountApi;
  locale: Locale;
  privacyUrl: string;
}) => {
  const strings = accountMessages[locale];
  const emailId = useId();
  const codeId = useId();
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const refresh = useCallback(
    () =>
      api
        .status()
        .then(setStatus)
        .catch(() => setStatus({ signedIn: false })),
    [api],
  );
  useEffect(() => void refresh(), [refresh]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch {
      setProblem('accountFailed');
    } finally {
      setBusy(false);
    }
  };

  const sendCode = (event: FormEvent) => {
    event.preventDefault();
    const consent = api.consent(); // inside the click, before any await (Firefox)
    void run(async () => {
      if (!(await consent)) return setProblem('accountNoConsent');
      const result = await api.requestCode(email);
      if (result === 'sent') setCodeSent(true);
      else setProblem(PROBLEM[result] ?? 'accountFailed');
    });
  };

  const signIn = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const result = await api.verify(email, code);
      if (result !== 'signed-in') return setProblem(PROBLEM[result] ?? 'accountFailed');
      setCode('');
      setCodeSent(false);
      await refresh();
    });
  };

  const time = (iso: string) =>
    new Intl.DateTimeFormat(LOCALE_TAGS[locale], { dateStyle: 'short', timeStyle: 'short' }).format(
      new Date(iso),
    );

  return (
    <details className="group rounded-2xl bg-ink-900 p-3">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-ink-100">
        {strings.account}
      </summary>
      <div className="mt-2 space-y-3">
        <p className="text-xs text-ink-300">
          {strings.accountHint}{' '}
          <a href={privacyUrl} target="_blank" rel="noreferrer" className="text-lens-300 underline">
            {strings.accountPrivacy}
          </a>
        </p>

        {problem && (
          <p role={problem === 'accountDeleted' ? 'status' : 'alert'} className="text-xs text-ink-100">
            {strings[problem]}
          </p>
        )}

        {status?.signedIn === false && !codeSent && (
          <form onSubmit={sendCode} className="space-y-2">
            <label htmlFor={emailId} className="block text-xs text-ink-300">
              {strings.accountEmail}
            </label>
            <input
              id={emailId}
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={input}
            />
            <button type="submit" disabled={busy} className={`${button} w-full bg-lens-400 text-ink-950`}>
              {strings.accountSendCode}
            </button>
          </form>
        )}

        {status?.signedIn === false && codeSent && (
          <form onSubmit={signIn} className="space-y-2">
            <p role="status" className="text-xs text-ink-300">
              {interpolate(strings.accountCodeSent, { email })}
            </p>
            <label htmlFor={codeId} className="block text-xs text-ink-300">
              {strings.accountCode}
            </label>
            <input
              id={codeId}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              className={`${input} font-mono tracking-[0.4em] tabular-nums`}
            />
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className={`${button} flex-1 bg-lens-400 text-ink-950`}>
                {strings.accountSignIn}
              </button>
              <button
                type="button"
                onClick={() => setCodeSent(false)}
                className={`${button} border border-white/10 text-ink-200`}
              >
                {strings.accountOtherEmail}
              </button>
            </div>
          </form>
        )}

        {status?.signedIn && (
          <div className="space-y-2">
            <p className="text-sm text-ink-100">
              {interpolate(strings.accountSignedIn, { email: status.email })}
            </p>
            <p className="text-xs text-ink-300" aria-live="polite">
              {busy
                ? strings.accountSyncing
                : status.lastSyncedAt
                  ? interpolate(strings.accountLastSync, { time: time(status.lastSyncedAt) })
                  : strings.accountNeverSynced}
              {status.pending > 0 && ` · ${interpolate(strings.accountPending, { n: status.pending })}`}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const result = await api.sync();
                    if (result.status === 'no-consent') setProblem('accountNoConsent');
                    else if (result.status === 'failed') setProblem('accountFailed');
                    await refresh();
                  })
                }
                className={`${button} flex-1 bg-lens-400 text-ink-950`}
              >
                {strings.accountSyncNow}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(async () => api.signOut().then(refresh))}
                className={`${button} border border-white/10 text-ink-200`}
              >
                {strings.accountSignOut}
              </button>
            </div>
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center text-xs text-ink-300">
                {strings.accountDelete}
              </summary>
              <p className="text-xs text-ink-300">{strings.accountDeleteHint}</p>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const result = await api.remove();
                    setProblem(result === 'deleted' ? 'accountDeleted' : 'accountFailed');
                    await refresh();
                  })
                }
                className={`${button} mt-2 w-full border border-warn-400/40 text-ink-100`}
              >
                {strings.accountDeleteConfirm}
              </button>
            </details>
          </div>
        )}
      </div>
    </details>
  );
};
