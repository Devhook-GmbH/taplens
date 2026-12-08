import { describe, expect, it } from 'vitest';
import { renderRich } from './rich-text';

describe('renderRich', () => {
  it('renders bold, code and links with interpolated parameters', () => {
    expect(
      renderRich('**{company}** stores `chrome.storage` — write to [{mail}](mailto:{mail}).', {
        company: 'Example S.r.l.',
        mail: 'privacy@example.test',
      }),
    ).toBe(
      '<strong>Example S.r.l.</strong> stores <code>chrome.storage</code> — write to <a href="mailto:privacy@example.test">privacy@example.test</a>.',
    );
  });

  it('marks external links rel=noopener and allows site-relative ones', () => {
    expect(renderRich('[Garante](https://www.garanteprivacy.it)')).toBe(
      '<a href="https://www.garanteprivacy.it" rel="noopener">Garante</a>',
    );
    expect(renderRich('[Cookie](/de/cookie)')).toBe('<a href="/de/cookie">Cookie</a>');
  });

  it('escapes HTML in templates and parameters (no injection)', () => {
    const out = renderRich('<img src=x onerror=alert(1)> **{v}**', { v: '<script>alert("x")</script>' });
    expect(out).not.toMatch(/<img|<script/);
    expect(out).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
  });

  it('refuses unsafe link targets', () => {
    expect(renderRich('[x](javascript:alert(1))')).not.toContain('<a');
    expect(renderRich('[x](http://plain.example)')).not.toContain('<a');
    expect(renderRich('[x](data:text/html,hi)')).not.toContain('<a');
  });
});
