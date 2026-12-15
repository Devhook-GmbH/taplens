import { interpolate } from '../i18n/format.ts';
import { LOCALE_TAGS, type Locale } from '../i18n/locales.ts';
import { UPDATES_LIMITS } from './contract.ts';
import { de } from './i18n/de.ts';
import { en } from './i18n/en.ts';
import { es } from './i18n/es.ts';
import { fr } from './i18n/fr.ts';
import { it } from './i18n/it.ts';

export const confirmationEmailMessages = { en, it, de, es, fr } as const;

export interface ConfirmationEmail {
  readonly subject: string;
  readonly html: string;
  readonly text: string;
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The double opt-in e-mail: transactional (it only exists because of a request on our form), so no
 * unsubscribe link; it states plainly what happens if the recipient ignores it. Same visual language
 * as the changelog e-mail (tools/release): e-mail clients need inline styles and literal colours.
 */
export const renderConfirmationEmail = (locale: Locale, confirmUrl: string): ConfirmationEmail => {
  const m = confirmationEmailMessages[locale];
  const validity = interpolate(m.validity, { hours: UPDATES_LIMITS.tokenTtlHours });
  const url = escapeHtml(confirmUrl);
  const html = `<!doctype html>
<html lang="${LOCALE_TAGS[locale]}"><body style="margin:0;background:#07090c;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#e8ecf2">
  <span style="display:none;max-height:0;overflow:hidden">${escapeHtml(m.preview)}</span>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
    <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#0c0f14;border:1px solid #212835;border-radius:16px">
      <tr><td style="padding:28px 28px 8px">
        <p style="margin:0;color:#5ff0ae;font-size:12px;letter-spacing:.12em;text-transform:uppercase">TapLens</p>
        <h1 style="margin:8px 0 0;font-size:24px;line-height:1.2;color:#f6f8fb">${escapeHtml(m.heading)}</h1>
      </td></tr>
      <tr><td style="padding:8px 28px;font-size:15px;line-height:1.6;color:#c4ccd8">${escapeHtml(m.body)}</td></tr>
      <tr><td style="padding:8px 28px">
        <a href="${url}" style="display:inline-block;background:#5ff0ae;color:#07090c;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:999px">${escapeHtml(m.button)}</a>
      </td></tr>
      <tr><td style="padding:8px 28px 28px;font-size:13px;line-height:1.6;color:#97a2b5">${escapeHtml(validity)}<br>${escapeHtml(m.ignore)}</td></tr>
    </table>
  </td></tr></table>
</body></html>`;
  const text = `${m.heading}\n\n${m.body}\n\n${m.button}: ${confirmUrl}\n\n${validity}\n${m.ignore}\n`;
  return { subject: m.subject, html, text };
};
