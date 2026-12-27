import type { WebEnv } from '@taplens/shared/env';
import { describe, expect, it } from 'vitest';
import { dictionaries } from '../i18n';
import { en } from '../i18n/en';
import { it as itDict } from '../i18n/it';
import { FEATURE_AVAILABILITY } from './availability';
import { browserSupportLines, buildLlmsFullTxt, buildLlmsTxt } from './llms';
import { AI_BOTS, robotsTxt } from './robots';
import { SECURITY_TXT_LIFETIME_DAYS, securityTxt } from './security-txt';
import { homeJsonLd, LICENSE_URL, serializeJsonLd } from './structured-data';

const env: WebEnv = {
  PUBLIC_SITE_URL: 'https://example.test',
  PUBLIC_CHROME_WEB_STORE_URL: 'https://chromewebstore.google.com/detail/x',
  PUBLIC_FIREFOX_ADD_ONS_URL: 'https://addons.mozilla.org/addon/x',
  PUBLIC_COMPANY_LEGAL_NAME: 'Example S.r.l.',
  PUBLIC_COMPANY_VAT_ID: 'IT00000000000',
  PUBLIC_COMPANY_ADDRESS: 'Via Esempio 1',
  PUBLIC_COMPANY_URL: 'https://company.example.test',
  PUBLIC_CONTACT_EMAIL: 'hello@example.test',
  PUBLIC_PRIVACY_EMAIL: 'privacy@example.test',
  PUBLIC_SUPABASE_URL: 'https://db.example.test',
  PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  PUBLIC_ACCOUNT_SYNC: false,
};
const REPO = 'https://code.example.test/org/repo';

describe('structured data', () => {
  it('builds a SoftwareApplication + FAQPage graph', () => {
    const graph = homeJsonLd(env, en, 'en')['@graph'] as Array<Record<string, unknown>>;
    const types = graph.map((node) => node['@type']);
    expect(types).toEqual(['Organization', 'WebSite', 'SoftwareApplication', 'FAQPage', 'WebPage']);
    const app = graph[2] as Record<string, unknown>;
    expect(app.url).toBe('https://example.test');
    expect(app.isAccessibleForFree).toBe(true);
    // Only shipped features are advertised (the release switches decide); the only offer is free.
    const live = en.features.items.filter((_, i) => FEATURE_AVAILABILITY[i] === 'live');
    expect(live.length).toBeGreaterThan(0);
    expect(app.featureList).toEqual(live.map((f) => `${f.title}: ${f.body}`));
    expect(app.offers).toEqual({
      '@type': 'Offer',
      name: 'Free',
      price: '0',
      priceCurrency: 'EUR',
      url: env.PUBLIC_CHROME_WEB_STORE_URL,
      availability: 'https://schema.org/InStock',
    });
    expect(app.sameAs).toEqual([env.PUBLIC_CHROME_WEB_STORE_URL, env.PUBLIC_FIREFOX_ADD_ONS_URL]);
    expect(app.softwareRequirements).toContain('https://endstep.cc');
    expect(graph[4]).toMatchObject({
      about: { '@id': app['@id'] },
      isPartOf: { '@id': 'https://example.test#website' },
    });
    expect((graph[3]?.mainEntity as unknown[] | undefined)?.length).toBe(en.faq.items.length);
  });

  it('states the license and the source code only while the repository is configured', () => {
    const closed = homeJsonLd(env, en, 'en')['@graph'] as Array<Record<string, unknown>>;
    expect(closed[2]).not.toHaveProperty('license');
    expect(closed.map((node) => node['@type'])).not.toContain('SoftwareSourceCode');

    const graph = homeJsonLd({ ...env, PUBLIC_SOURCE_REPO_URL: REPO }, en, 'en')['@graph'] as Array<
      Record<string, unknown>
    >;
    const app = graph[2] as Record<string, unknown>;
    const source = graph.find((node) => node['@type'] === 'SoftwareSourceCode');
    expect(app.license).toBe(LICENSE_URL);
    expect(source).toMatchObject({
      codeRepository: REPO,
      license: LICENSE_URL,
      targetProduct: { '@id': app['@id'] },
      publisher: { '@id': 'https://company.example.test#organization' },
    });
    expect(app.subjectOf).toEqual({ '@id': source?.['@id'] });
  });

  it('localises URL and language for non-default locales', () => {
    const graph = homeJsonLd(env, itDict, 'it')['@graph'] as Array<Record<string, unknown>>;
    expect(graph[2]?.url).toBe('https://example.test/it');
    expect(graph[2]?.inLanguage).toBe('it-IT');
    expect(graph[2]?.description).toBe(itDict.meta.description);
  });

  it('escapes </script> breakouts', () => {
    expect(serializeJsonLd({ a: '</script><script>' })).not.toContain('</script>');
  });
});

describe('llms.txt', () => {
  it('contains the title, compatibility statement and every FAQ', () => {
    const txt = buildLlmsTxt(env, en);
    expect(txt.startsWith('# TapLens\n')).toBe(true);
    expect(txt).toContain('not affiliated with Endstep');
    for (const item of en.faq.items) expect(txt).toContain(`### ${item.q}`);
  });

  it('mentions the open-source repository only when it is configured', () => {
    expect(buildLlmsTxt(env, en)).not.toContain('Source code:');
    expect(
      buildLlmsTxt({ ...env, PUBLIC_SOURCE_REPO_URL: 'https://code.example.test/org/repo' }, en),
    ).toContain('Source code: https://code.example.test/org/repo (open source, Apache-2.0 license).');
    expect(buildLlmsTxt(env, en)).not.toContain('- [Source code');
    expect(buildLlmsTxt({ ...env, PUBLIC_SOURCE_REPO_URL: REPO }, en)).toMatch(
      /## Links\n[\s\S]*- \[Source code \(open source, Apache-2\.0\)\]\(https:\/\/code\.example\.test\/org\/repo\)\n/,
    );
  });

  it('lists every language version with its privacy policy', () => {
    const txt = buildLlmsTxt(env, en);
    expect(txt).toContain('## Languages');
    for (const path of ['https://example.test ·', '/it', '/de/privacy', '/es', '/fr/privacy'])
      expect(txt).toContain(path);
    expect(txt).toContain('- [Home](https://example.test)');
  });
});

describe('llms.txt browser support and formats', () => {
  it('names the stores it is really in: Firefox only once live, Safari never claimed', () => {
    const soon = browserSupportLines(env, 'soon').join('\n');
    expect(soon).toContain('Chrome, Microsoft Edge, Brave');
    expect(soon).toContain('Firefox: coming soon');
    expect(soon).toContain('Safari: not supported yet');
    expect(soon).toContain(env.PUBLIC_CHROME_WEB_STORE_URL);
    const live = browserSupportLines(env, 'live').join('\n');
    expect(live).toContain('Firefox 142+');
    expect(live).toContain(env.PUBLIC_FIREFOX_ADD_ONS_URL);
    expect(soon).not.toContain(env.PUBLIC_FIREFOX_ADD_ONS_URL);
    expect(live).not.toContain('coming soon');
    expect(live).toContain('Safari: not supported yet');
  });

  it('lists the formats by their display names', () => {
    const txt = buildLlmsTxt(env, en);
    expect(txt).toContain('## Browser support');
    expect(txt).toMatch(
      /## Formats\n.*Standard, Pioneer, Modern.*Penny Dreadful, Limited; anything else is recorded as "Other"/,
    );
  });
});

describe('GEO: llms-full.txt and robots.txt', () => {
  it('llms.txt links the company, the compatible client and the full text', () => {
    const txt = buildLlmsTxt(env, en);
    expect(txt).toContain('- [Example S.r.l.](https://company.example.test)');
    expect(txt).toContain('(https://endstep.cc)');
    expect(txt).toContain('https://example.test/llms-full.txt');
    expect(txt).toContain('designed, developed and maintained by Example S.r.l.');
    expect(txt).toContain('- [Support and bug reports](https://example.test/support)');
  });

  it('llms.txt answers what it is, who it is for and where it works, before the details', () => {
    const txt = buildLlmsTxt(env, en);
    const head = txt.slice(0, txt.indexOf('## Features'));
    expect(head).toContain('- Category: browser extension');
    expect(head).toContain('- For: Magic: The Gathering players');
    expect(head).toContain('not on MTG Arena or Magic Online');
  });

  it('llms-full.txt carries the brief plus both legal texts with placeholders filled', () => {
    const txt = buildLlmsFullTxt(env, en);
    expect(txt.startsWith(buildLlmsTxt(env, en).trimEnd())).toBe(true);
    for (const section of [...en.legal.privacy.sections, ...en.legal.cookie.sections])
      expect(txt).toContain(`### ${section.heading}`);
    expect(txt).toContain('privacy@example.test');
    expect(txt).not.toMatch(/\{(company|address|vatId|privacyEmail)\}/);
  });

  it('robots.txt welcomes search and AI crawlers, hides /admin, and points to the sitemap', () => {
    const txt = robotsTxt('https://example.test');
    for (const bot of ['Googlebot', ...AI_BOTS, '*']) expect(txt).toContain(`User-agent: ${bot}\n`);
    expect(txt.match(/^Disallow: \/admin$/gm)).toHaveLength(3);
    expect(txt).not.toMatch(/^Disallow: \/$/m);
    expect(txt.trimEnd().endsWith('Sitemap: https://example.test/sitemap-index.xml')).toBe(true);
  });
});

describe('everything is free, and unreleased features are labelled', () => {
  it('no paid plan anywhere in the generated GEO/SEO output, in any language', () => {
    for (const dict of Object.values(dictionaries)) {
      const out = [buildLlmsFullTxt(env, dict), serializeJsonLd(homeJsonLd(env, dict, 'en'))].join('\n');
      expect(out).not.toMatch(/\bPro\b|1[.,]99|Lifetime|Stripe/);
    }
  });

  it('llms.txt flags every feature that is not shipped yet', () => {
    const txt = buildLlmsTxt(env, en);
    en.features.items.forEach((item, i) => {
      const soon = FEATURE_AVAILABILITY[i] !== 'live';
      expect(txt).toContain(`- **${item.title}**${soon ? ' (coming soon)' : ''}:`);
    });
    expect(txt).toContain('- Bug reports with anonymous diagnostics\n');
  });
});

describe('security.txt (RFC 9116)', () => {
  const now = new Date('2026-12-27T18:45:00Z');

  it('prefers private vulnerability reporting on the repository, then the privacy e-mail', () => {
    const txt = securityTxt({ ...env, PUBLIC_SOURCE_REPO_URL: `${REPO}/` }, now);
    expect(txt.split('\n')).toEqual([
      `Contact: ${REPO}/security/advisories/new`,
      'Contact: mailto:privacy@example.test',
      'Expires: 2027-12-26T00:00:00.000Z',
      `Policy: ${REPO}/security/policy`,
      'Preferred-Languages: en, it',
      'Canonical: https://example.test/.well-known/security.txt',
      '',
    ]);
  });

  it('falls back to the e-mail alone and always expires less than a year ahead', () => {
    const txt = securityTxt(env, now);
    expect(txt).not.toContain('advisories');
    expect(txt).not.toContain('Policy:');
    expect(txt).toContain('Contact: mailto:privacy@example.test\n');
    const expires = new Date(txt.match(/^Expires: (.+)$/m)?.[1] ?? '');
    const days = (expires.getTime() - now.getTime()) / 86_400_000;
    expect(days).toBeGreaterThan(SECURITY_TXT_LIFETIME_DAYS - 1);
    expect(days).toBeLessThan(365);
  });
});
