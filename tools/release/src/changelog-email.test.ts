import { describe, expect, it } from 'vitest';
import { renderChangelogEmail, UNSUBSCRIBE_PLACEHOLDER, versionFromTag } from './changelog-email';

describe('changelog e-mail', () => {
  it('extracts the version from release-please tags', () => {
    expect(versionFromTag('extension-v1.4.0')).toBe('1.4.0');
    expect(versionFromTag('v2.0.0-beta.1')).toBe('2.0.0-beta.1');
  });

  it('renders markdown notes, escapes raw HTML and includes the unsubscribe link', () => {
    const email = renderChangelogEmail({
      tag: 'extension-v1.4.0',
      notes: '### Features\n* overlay remembers its position <script>alert(1)</script>',
      siteUrl: 'https://example.test',
    });
    expect(email.subject).toBe('TapLens 1.4.0 is out');
    expect(email.html).toContain('<h3>Features</h3>');
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain(UNSUBSCRIBE_PLACEHOLDER);
    expect(email.text).toContain(UNSUBSCRIBE_PLACEHOLDER);
  });

  it('falls back to a generic message without notes', () => {
    expect(renderChangelogEmail({ tag: 'v1.0.0', notes: '', siteUrl: 'https://x.test' }).html).toContain(
      'Bug fixes',
    );
  });
});
