import { marked } from 'marked';

export interface ChangelogEmailInput {
  readonly tag: string;
  readonly notes: string;
  readonly siteUrl: string;
}

export interface ChangelogEmail {
  readonly subject: string;
  readonly previewText: string;
  readonly html: string;
  readonly text: string;
}

/** e.g. "extension-v1.4.0" → "1.4.0" */
export const versionFromTag = (tag: string): string => tag.replace(/^.*?v(?=\d)/, '');

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Resend replaces this placeholder with a per-recipient unsubscribe link (GDPR / CAN-SPAM). */
export const UNSUBSCRIBE_PLACEHOLDER = '{{{RESEND_UNSUBSCRIBE_URL}}}';

export const renderChangelogEmail = ({ tag, notes, siteUrl }: ChangelogEmailInput): ChangelogEmail => {
  const version = versionFromTag(tag);
  // Release notes come from our own commits, but raw HTML is escaped anyway (defence in depth).
  const body = notes.trim()
    ? (marked.parse(escapeHtml(notes.trim()), { async: false, gfm: true }) as string)
    : '<p>Bug fixes and performance improvements.</p>';

  const html = `<!doctype html>
<html lang="en"><body style="margin:0;background:#07090c;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#e8ecf2">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
    <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#0c0f14;border:1px solid #212835;border-radius:16px">
      <tr><td style="padding:28px 28px 8px">
        <p style="margin:0;color:#5ff0ae;font-size:12px;letter-spacing:.12em;text-transform:uppercase">TapLens ${escapeHtml(version)}</p>
        <h1 style="margin:8px 0 0;font-size:24px;line-height:1.2;color:#f6f8fb">What’s new in TapLens</h1>
      </td></tr>
      <tr><td style="padding:8px 28px 8px;font-size:15px;line-height:1.6;color:#c4ccd8">${body}</td></tr>
      <tr><td style="padding:8px 28px 28px">
        <a href="${escapeHtml(siteUrl)}" style="display:inline-block;background:#5ff0ae;color:#07090c;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:999px">Open TapLens</a>
      </td></tr>
    </table>
    <p style="margin:16px 0 0;font-size:12px;color:#808ca0">The extension updates automatically in your browser.
      <a href="${UNSUBSCRIBE_PLACEHOLDER}" style="color:#808ca0">Unsubscribe</a></p>
  </td></tr></table>
</body></html>`;

  const text = `TapLens ${version}\n\n${notes.trim() || 'Bug fixes and performance improvements.'}\n\n${siteUrl}\n\nUnsubscribe: ${UNSUBSCRIBE_PLACEHOLDER}\n`;

  return {
    subject: `TapLens ${version} is out`,
    previewText: `What’s new in TapLens ${version}`,
    html,
    text,
  };
};
