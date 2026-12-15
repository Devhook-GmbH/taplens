import { DEFAULT_LOCALE, isLocale, type Locale } from '../i18n/locales.ts';
import type { ConfirmationEmail } from './confirmation-email.ts';
import { renderConfirmationEmail } from './confirmation-email.ts';
import {
  ConfirmFormSchema,
  HONEYPOT_FIELD,
  SubscribeFormSchema,
  UPDATES_LIMITS,
  type UpdatesStatus,
  updatesConfirmUrl,
  updatesStatusUrl,
} from './contract.ts';
import { openToken, sealToken } from './token.ts';

/** Outcome of reserving a confirmation e-mail for an address (rate limits, atomically in the DB). */
export type ClaimResult = 'ok' | 'cooldown' | 'busy';

/** What the handler needs from the outside world (adapters: Supabase RPC, Resend REST). */
export interface UpdatesPorts {
  /** Reserves one confirmation e-mail for the address within the limits of UPDATES_LIMITS. */
  readonly claim: (email: string) => Promise<ClaimResult>;
  readonly sendConfirmation: (to: string, email: ConfirmationEmail) => Promise<boolean>;
  /** Adds the address to the subscribers segment as subscribed (creating or re-subscribing it). */
  readonly subscribe: (email: string) => Promise<boolean>;
  /** Stores the pseudonymous proof of consent (keyed hash + confirmation time). */
  readonly recordConsent: (email: string) => Promise<void>;
}

export interface UpdatesConfig {
  /** The landing's public URL: the only accepted Origin and the only redirect target. */
  readonly siteUrl: string;
  /** Server secret the confirmation-token key is derived from (HKDF). */
  readonly tokenSecret: string;
  readonly now?: () => number;
  /** Error codes only: never an address, a token, a body or a header. */
  readonly log?: (event: string) => void;
}

const HOUR_MS = 3_600_000;

/**
 * The `updates` Edge Function as a pure request → response mapping. A plain HTML form posts here;
 * every outcome is a 303 to the landing's /updates page (status in the fragment), so the flow works
 * without JavaScript and the browser never shows a JSON body. Answers never reveal whether an
 * address is known: cooldown, honeypot and success all read "check your e-mail".
 */
export const createUpdatesHandler = (config: UpdatesConfig, ports: UpdatesPorts) => {
  const site = new URL(config.siteUrl).origin;
  const now = config.now ?? Date.now;
  const log = config.log ?? (() => undefined);

  const redirect = (locale: Locale, status: UpdatesStatus): Response =>
    new Response(null, {
      status: 303,
      headers: { location: updatesStatusUrl(site, locale, status), 'cache-control': 'no-store' },
    });
  const refuse = (status: number): Response =>
    new Response(null, { status, headers: { 'cache-control': 'no-store' } });

  const subscribe = async (form: Record<string, string>, locale: Locale): Promise<Response> => {
    const parsed = SubscribeFormSchema.safeParse(form);
    if (!parsed.success) return redirect(locale, 'invalid');
    // A bot filled the hidden field: same answer as a success, nothing sent, nothing stored.
    if (parsed.data[HONEYPOT_FIELD]) return redirect(locale, 'check-email');
    const { email } = parsed.data;
    const claim = await ports.claim(email);
    if (claim === 'busy') return redirect(locale, 'busy');
    if (claim === 'cooldown') return redirect(locale, 'check-email');
    const token = await sealToken(config.tokenSecret, {
      email,
      locale,
      exp: now() + UPDATES_LIMITS.tokenTtlHours * HOUR_MS,
    });
    const sent = await ports.sendConfirmation(
      email,
      renderConfirmationEmail(locale, updatesConfirmUrl(site, locale, token)),
    );
    if (!sent) {
      log('confirmation_send_failed');
      return redirect(locale, 'error');
    }
    return redirect(locale, 'check-email');
  };

  const confirm = async (form: Record<string, string>, locale: Locale): Promise<Response> => {
    const parsed = ConfirmFormSchema.safeParse(form);
    if (!parsed.success) return redirect(locale, 'expired');
    const opened = await openToken(config.tokenSecret, parsed.data.token, now());
    if (!opened.ok) return redirect(locale, 'expired');
    if (!(await ports.subscribe(opened.email))) {
      log('subscribe_failed');
      return redirect(opened.locale, 'error');
    }
    try {
      await ports.recordConsent(opened.email);
    } catch {
      log('consent_record_failed'); // subscribed anyway: Resend keeps the contact's own record
    }
    return redirect(opened.locale, 'confirmed');
  };

  return async (req: Request): Promise<Response> => {
    if (req.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } });
    // A cross-site form POST always carries Origin: anything else did not come from our pages.
    if (req.headers.get('origin') !== site) return refuse(403);
    if (!(req.headers.get('content-type') ?? '').startsWith('application/x-www-form-urlencoded')) {
      return refuse(415);
    }
    const raw = await req.text();
    if (raw.length > UPDATES_LIMITS.maxBodyBytes) return refuse(413);
    const form = Object.fromEntries(new URLSearchParams(raw));
    const locale = isLocale(form.locale) ? form.locale : DEFAULT_LOCALE;
    try {
      if (form.intent === 'subscribe') return await subscribe(form, locale);
      if (form.intent === 'confirm') return await confirm(form, locale);
      return redirect(locale, 'invalid');
    } catch {
      log('unexpected_failure');
      return redirect(locale, 'error');
    }
  };
};
