import type { WebEnv } from '@taplens/shared/env';
import { describe, expect, it } from 'vitest';
import { en } from '../i18n/en';
import { it as itDict } from '../i18n/it';
import { buildLlmsTxt } from './llms';
import { homeJsonLd, serializeJsonLd } from './structured-data';

const env: WebEnv = {
  PUBLIC_SITE_URL: 'https://example.test',
  PUBLIC_CHROME_WEB_STORE_URL: 'https://chromewebstore.google.com/detail/x',
  PUBLIC_COMPANY_LEGAL_NAME: 'Example S.r.l.',
  PUBLIC_COMPANY_VAT_ID: 'IT00000000000',
  PUBLIC_COMPANY_ADDRESS: 'Via Esempio 1',
  PUBLIC_COMPANY_URL: 'https://company.example.test',
  PUBLIC_CONTACT_EMAIL: 'hello@example.test',
  PUBLIC_PRIVACY_EMAIL: 'privacy@example.test',
  PUBLIC_SUPABASE_URL: 'https://db.example.test',
  PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
};

describe('structured data', () => {
  it('builds a SoftwareApplication + FAQPage graph', () => {
    const graph = homeJsonLd(env, en, 'en')['@graph'] as Array<Record<string, unknown>>;
    const types = graph.map((node) => node['@type']);
    expect(types).toEqual(['Organization', 'WebSite', 'SoftwareApplication', 'FAQPage']);
    const app = graph[2] as Record<string, unknown>;
    expect(app.url).toBe('https://example.test');
    expect((graph[3]?.mainEntity as unknown[] | undefined)?.length).toBe(en.faq.items.length);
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

  it('lists every language version with its privacy policy', () => {
    const txt = buildLlmsTxt(env, en);
    expect(txt).toContain('## Languages');
    for (const path of ['https://example.test ·', '/it', '/de/privacy', '/es', '/fr/privacy'])
      expect(txt).toContain(path);
    expect(txt).toContain('- [Home](https://example.test)');
  });
});
