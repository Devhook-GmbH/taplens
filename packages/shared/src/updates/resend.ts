import type { ConfirmationEmail } from './confirmation-email.ts';
import type { UpdatesPorts } from './handler.ts';

/** Resend's REST API (a third-party endpoint, like the one the official SDK hard-codes). */
const API = 'https://api.resend.com';

export interface ResendOptions {
  readonly apiKey: string;
  /** Verified sender, `Name <address>`. */
  readonly from: string;
  /** The subscribers segment the changelog broadcast goes to (RESEND_SEGMENT_ID). */
  readonly segmentId: string;
  /** Injected: the Edge Function passes the runtime's fetch, tests a fake. */
  readonly fetch: typeof fetch;
  readonly timeoutMs?: number;
}

/**
 * Resend adapter of the `updates` ports, over plain REST (no SDK in the Edge Function). Results are
 * booleans: callers map failures to a status page, and nothing here logs a response body, which may
 * echo the address.
 */
export const createResendPorts = ({
  apiKey,
  from,
  segmentId,
  fetch: request,
  timeoutMs = 8_000,
}: ResendOptions): Pick<UpdatesPorts, 'sendConfirmation' | 'subscribe'> => {
  const call = (path: string, method: string, body?: unknown) =>
    request(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${apiKey}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  const contact = (email: string) => `/contacts/${encodeURIComponent(email)}`;

  return {
    async sendConfirmation(to: string, email: ConfirmationEmail) {
      const res = await call('/emails', 'POST', {
        from,
        to: [to],
        subject: email.subject,
        html: email.html,
        text: email.text,
      });
      return res.ok;
    },

    async subscribe(email: string) {
      const existing = await call(contact(email), 'GET');
      if (existing.status === 404) {
        const created = await call('/contacts', 'POST', {
          email,
          unsubscribed: false,
          segments: [{ id: segmentId }],
        });
        return created.ok;
      }
      if (!existing.ok) return false;
      // Known contact (e.g. unsubscribed earlier, then confirmed again): subscribe it and make sure
      // it belongs to the segment. Adding an existing membership is not an error worth failing on.
      const updated = await call(contact(email), 'PATCH', { unsubscribed: false });
      if (!updated.ok) return false;
      const added = await call(`${contact(email)}/segments/${encodeURIComponent(segmentId)}`, 'POST');
      return added.ok || added.status === 409;
    },
  };
};
