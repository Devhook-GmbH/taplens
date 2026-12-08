import { describe, expect, it } from 'vitest';
import { ExtensionEnvSchema } from '../env/extension';
import { EnvValidationError, parseEnv } from '../env/parse';
import { booleanFlag } from '../env/primitives';
import { ReleaseEmailEnvSchema } from '../env/release';
import { WebEnvSchema } from '../env/web';

const web = {
  PUBLIC_SITE_URL: 'https://example.test/',
  PUBLIC_CHROME_WEB_STORE_URL: 'https://chromewebstore.google.com/detail/x',
  PUBLIC_COMPANY_LEGAL_NAME: 'Example S.r.l.',
  PUBLIC_COMPANY_VAT_ID: 'IT00000000000',
  PUBLIC_COMPANY_ADDRESS: 'Via Esempio 1, 00100 Roma (RM)',
  PUBLIC_COMPANY_URL: 'https://company.example.test',
  PUBLIC_CONTACT_EMAIL: 'hello@example.test',
  PUBLIC_PRIVACY_EMAIL: 'privacy@example.test',
  PUBLIC_SUPABASE_URL: 'https://db.example.test',
  PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
};

describe('parseEnv', () => {
  it('parses and normalises URLs (no trailing slash)', () => {
    expect(parseEnv(WebEnvSchema, web, 'web').PUBLIC_SITE_URL).toBe('https://example.test');
  });

  it('allows http only for localhost', () => {
    expect(
      parseEnv(WebEnvSchema, { ...web, PUBLIC_SITE_URL: 'http://localhost:4321' }, 'web').PUBLIC_SITE_URL,
    ).toBe('http://localhost:4321');
    expect(() => parseEnv(WebEnvSchema, { ...web, PUBLIC_SITE_URL: 'http://example.test' }, 'web')).toThrow(
      /https/,
    );
  });

  it('reports missing keys by name and never echoes values', () => {
    const secretLooking = 're_should_never_be_printed_1234567890';
    try {
      parseEnv(ReleaseEmailEnvSchema, { RESEND_API_KEY: secretLooking.replace('re_', 'xx_') }, 'release');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      const message = (error as Error).message;
      expect(message).toContain('RESEND_SEGMENT_ID: missing');
      expect(message).not.toContain('should_never_be_printed');
    }
  });

  it('validates the extension env', () => {
    const result = ExtensionEnvSchema.safeParse({
      WXT_SITE_URL: 'https://example.test',
      WXT_API_BASE_URL: 'https://api.example.test',
      WXT_SUPABASE_URL: 'https://x.supabase.example.test',
      WXT_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x',
      WXT_BUG_REPORT_URL: 'https://example.test/bug',
    });
    expect(result.success).toBe(true);
  });

  it('parses boolean flags', () => {
    expect(booleanFlag.parse('true')).toBe(true);
    expect(booleanFlag.parse(false)).toBe(false);
  });

  it.each([
    ['a secret key', 'sb_secret_abcdef'],
    ['a legacy service-role JWT', 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig'],
  ])('refuses %s where a publishable key is expected, without echoing it', (_name, key) => {
    expect(() => parseEnv(WebEnvSchema, { ...web, PUBLIC_SUPABASE_PUBLISHABLE_KEY: key }, 'web')).toThrow(
      /PUBLIC_SUPABASE_PUBLISHABLE_KEY: must be a publishable key/,
    );
    try {
      parseEnv(WebEnvSchema, { ...web, PUBLIC_SUPABASE_PUBLISHABLE_KEY: key }, 'web');
    } catch (error) {
      expect((error as Error).message).not.toContain(key);
    }
  });

  it('accepts an optional Firefox add-on id and rejects malformed ones', () => {
    const ext = {
      WXT_SITE_URL: 'https://example.test',
      WXT_API_BASE_URL: 'https://api.example.test',
      WXT_SUPABASE_URL: 'https://x.supabase.example.test',
      WXT_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x',
      WXT_BUG_REPORT_URL: 'https://example.test/bug',
    };
    expect(ExtensionEnvSchema.parse(ext).WXT_FIREFOX_ADDON_ID).toBeUndefined();
    expect(
      ExtensionEnvSchema.parse({ ...ext, WXT_FIREFOX_ADDON_ID: '' }).WXT_FIREFOX_ADDON_ID,
    ).toBeUndefined();
    expect(
      ExtensionEnvSchema.parse({ ...ext, WXT_FIREFOX_ADDON_ID: 'addon@example.test' }).WXT_FIREFOX_ADDON_ID,
    ).toBe('addon@example.test');
    expect(
      ExtensionEnvSchema.safeParse({ ...ext, WXT_FIREFOX_ADDON_ID: '{6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f}' })
        .success,
    ).toBe(true);
    expect(ExtensionEnvSchema.safeParse({ ...ext, WXT_FIREFOX_ADDON_ID: 'not an id' }).success).toBe(false);
  });
});
