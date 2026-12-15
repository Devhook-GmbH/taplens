import * as z from 'zod/mini';
import { DEFAULT_LOCALE, LOCALES, type Locale } from '../i18n/locales.ts';

/**
 * Release-update e-mails with double opt-in (ADR-0027). The landing form posts (plain HTML form, no
 * JavaScript) to the `updates` Edge Function, which answers with a 303 back to the landing's
 * `/updates` page; the fragment names the outcome. One contract for the landing, the function and
 * the tests.
 */

/** Path of the Edge Function under the Supabase project URL. */
export const UPDATES_FUNCTION_PATH = '/functions/v1/updates';

/** Abuse limits. No IP address is ever read or stored: limits are per address and global. */
export const UPDATES_LIMITS = {
  /** Minimum gap between two confirmation e-mails to the same address. */
  cooldownMinutes: 10,
  /** Confirmation e-mails to one address per rolling 24 hours. */
  perAddressPerDay: 3,
  /** Confirmation e-mails in total per rolling hour (protects the sending quota and reputation). */
  globalPerHour: 60,
  /** Lifetime of a confirmation link. */
  tokenTtlHours: 48,
  /** Unconfirmed requests are purged after this many days (privacy policy). */
  unconfirmedRetentionDays: 30,
  /** Largest accepted form body: two short fields and a token. */
  maxBodyBytes: 4096,
} as const;

export const UPDATES_STATUSES = ['check-email', 'confirmed', 'expired', 'invalid', 'busy', 'error'] as const;
/** Outcome shown on the landing's /updates page (its URL fragment). */
export type UpdatesStatus = (typeof UPDATES_STATUSES)[number];

/** Name of the hidden anti-bot field: humans never see or fill it. */
export const HONEYPOT_FIELD = 'website';

const email = z.string().check(z.trim(), z.toLowerCase(), z.maxLength(254), z.email());

/** The signup form (`intent=subscribe`). The honeypot is accepted here and checked by the handler. */
export const SubscribeFormSchema = z.object({
  intent: z.literal('subscribe'),
  email,
  locale: z.enum(LOCALES),
  [HONEYPOT_FIELD]: z.optional(z.string()),
});

/** The confirmation form on /updates (`intent=confirm`), carrying the token from the e-mail link. */
export const ConfirmFormSchema = z.object({
  intent: z.literal('confirm'),
  token: z.string().check(z.minLength(1), z.maxLength(2048)),
  locale: z.enum(LOCALES),
});

/** The landing path of the /updates page: English unprefixed, like every landing page. */
export const updatesPagePath = (locale: Locale): string =>
  locale === DEFAULT_LOCALE ? '/updates' : `/${locale}/updates`;

/** Where the function sends the browser back to: the localized /updates page, outcome in the fragment. */
export const updatesStatusUrl = (siteUrl: string, locale: Locale, status: UpdatesStatus): string => {
  const url = new URL(updatesPagePath(locale), siteUrl);
  url.hash = status;
  return url.toString();
};

/** The link in the confirmation e-mail: the /updates page, which asks for an explicit click. */
export const updatesConfirmUrl = (siteUrl: string, locale: Locale, token: string): string => {
  const url = new URL(updatesPagePath(locale), siteUrl);
  url.searchParams.set('t', token);
  url.hash = 'confirm';
  return url.toString();
};
