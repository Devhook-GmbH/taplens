import { interpolate } from '@taplens/shared/i18n';

/**
 * Renders the tiny markup used by translated legal texts into safe HTML:
 *   **bold** → <strong>, `code` → <code>, [text](href) → <a> (mailto:, https: or site-relative only).
 * Security: the template and every parameter are HTML-escaped BEFORE markup is converted, so
 * translations and configuration values can never inject tags or attributes.
 */
const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const SAFE_HREF = /^(?:mailto:[^\s()]+|https:\/\/[^\s()]+|\/[^\s()]*)$/;

export const renderRich = (template: string, params: Readonly<Record<string, string>> = {}): string => {
  const escapedParams = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, escapeHtml(v)]));
  const html = interpolate(escapeHtml(template), escapedParams);
  return html
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, text: string, href: string) => {
      const raw = href.replace(/&amp;/g, '&');
      if (!SAFE_HREF.test(raw)) return whole;
      const external = raw.startsWith('https://');
      return `<a href="${href}"${external ? ' rel="noopener"' : ''}>${text}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
};

/**
 * Plain-text interpolation for sentences that may end on a parameter: a name that ends with an
 * abbreviation point ("Example S.r.l.") already closes the sentence, so "S.r.l.." becomes "S.r.l.".
 * An ellipsis ("...") is left alone.
 */
export const interpolateSentence = (template: string, params: Readonly<Record<string, string>>): string =>
  interpolate(template, params).replace(/(?<!\.)\.\.(?=\s|$)/g, '.');
