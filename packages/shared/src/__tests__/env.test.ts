import { describe, expect, it } from 'vitest';
import { ExtensionEnvSchema, ExtensionLocalBuildEnvSchema } from '../env/extension.ts';
import { MonitoringEnvSchema } from '../env/monitoring.ts';
import { EnvValidationError, parseEnv } from '../env/parse.ts';
import { booleanFlag, isLoopbackUrl, italianVatId, optionalText, optionalUrl } from '../env/primitives.ts';
import { ReleaseEmailEnvSchema } from '../env/release.ts';
import { WebEnvSchema } from '../env/web.ts';

const web = {
  PUBLIC_SITE_URL: 'https://example.test/',
  PUBLIC_CHROME_WEB_STORE_URL: 'https://chromewebstore.google.com/detail/x',
  PUBLIC_FIREFOX_ADD_ONS_URL: 'https://addons.mozilla.org/addon/x',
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
      WXT_COMPANY_NAME: 'Example Company S.r.l.',
      WXT_COMPANY_URL: 'https://company.example.test',
    });
    expect(result.success).toBe(true);
  });

  it('requires the publisher credit of the extension (name and https URL), naming keys only', () => {
    const ext = {
      WXT_SITE_URL: 'https://example.test',
      WXT_API_BASE_URL: 'https://api.example.test',
      WXT_SUPABASE_URL: 'https://x.supabase.example.test',
      WXT_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x',
    };
    expect(() => parseEnv(ExtensionEnvSchema, ext, 'extension')).toThrow(/WXT_COMPANY_NAME: missing/);
    expect(
      ExtensionEnvSchema.safeParse({ ...ext, WXT_COMPANY_NAME: '  ', WXT_COMPANY_URL: 'https://x.test' })
        .success,
    ).toBe(false);
    expect(
      ExtensionEnvSchema.safeParse({
        ...ext,
        WXT_COMPANY_NAME: 'Example',
        WXT_COMPANY_URL: 'http://company.example.test',
      }).success,
    ).toBe(false);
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
      WXT_COMPANY_NAME: 'Example Company S.r.l.',
      WXT_COMPANY_URL: 'https://company.example.test',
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
    // Account + sync flag (ADR-0017): off unless explicitly "true"; unset CI variables arrive as "".
    expect(ExtensionEnvSchema.parse(ext).WXT_ACCOUNT_SYNC).toBe(false);
    expect(ExtensionEnvSchema.parse({ ...ext, WXT_ACCOUNT_SYNC: '' }).WXT_ACCOUNT_SYNC).toBe(false);
    expect(ExtensionEnvSchema.parse({ ...ext, WXT_ACCOUNT_SYNC: 'false' }).WXT_ACCOUNT_SYNC).toBe(false);
    expect(ExtensionEnvSchema.parse({ ...ext, WXT_ACCOUNT_SYNC: 'true' }).WXT_ACCOUNT_SYNC).toBe(true);
    expect(ExtensionEnvSchema.safeParse({ ...ext, WXT_ACCOUNT_SYNC: 'yes' }).success).toBe(false);
  });
});

describe('local build settings (ADR-0056)', () => {
  /** The shape of a 2048-bit RSA public key in base64 DER (synthetic: no real key in the repo). */
  const key = `MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA${'Q'.repeat(300)}IDAQAB`;

  it('takes an optional base64 public key for the dev manifest, names the variable only on error', () => {
    expect(ExtensionLocalBuildEnvSchema.parse({}).TAPLENS_DEV_MANIFEST_KEY).toBeUndefined();
    expect(
      ExtensionLocalBuildEnvSchema.parse({ TAPLENS_DEV_MANIFEST_KEY: '' }).TAPLENS_DEV_MANIFEST_KEY,
    ).toBeUndefined();
    expect(
      ExtensionLocalBuildEnvSchema.parse({ TAPLENS_DEV_MANIFEST_KEY: ` ${key}\n` }).TAPLENS_DEV_MANIFEST_KEY,
    ).toBe(key);
    for (const bad of ['not a key', '-----BEGIN PUBLIC KEY-----', `MII${'Q'.repeat(20)}`, `${key}!`])
      expect(ExtensionLocalBuildEnvSchema.safeParse({ TAPLENS_DEV_MANIFEST_KEY: bad }).success, bad).toBe(
        false,
      );
    expect(() =>
      parseEnv(
        ExtensionLocalBuildEnvSchema,
        { TAPLENS_DEV_MANIFEST_KEY: 'secretish-value' },
        'extension (local build)',
      ),
    ).toThrow(/TAPLENS_DEV_MANIFEST_KEY: must be a base64 public key/);
    try {
      parseEnv(ExtensionLocalBuildEnvSchema, { TAPLENS_DEV_MANIFEST_KEY: 'secretish-value' }, 'x');
    } catch (error) {
      expect(String(error)).not.toContain('secretish-value');
    }
  });

  it('is not part of the bundled configuration', () => {
    expect(Object.keys(ExtensionEnvSchema.shape)).not.toContain('TAPLENS_DEV_MANIFEST_KEY');
    expect(Object.keys(ExtensionLocalBuildEnvSchema.shape).every((k) => !k.startsWith('WXT_'))).toBe(true);
  });
});

describe('Pulse monitors as code (ADR-0057)', () => {
  const monitoring = {
    PULSE_MONITORS_API_KEY: 'dp_live_test',
    PULSE_MCP_URL: 'https://pulse.example.test/api/mcp',
    PUBLIC_SITE_URL: 'https://example.test/',
    WXT_API_BASE_URL: 'https://ref.example.test/functions/v1',
  };

  it('defaults to a read-only plan with the nightly heartbeats off, unset Variables as ""', () => {
    const parsed = parseEnv(
      MonitoringEnvSchema,
      { ...monitoring, ENABLE_DB_BACKUP: '', PULSE_WEB_MONITOR_IDS: '', PULSE_BACKEND_MONITOR_IDS: '' },
      'monitoring',
    );
    expect(parsed).toMatchObject({
      MODE: 'plan',
      ENABLE_DB_BACKUP: false,
      PUBLIC_SITE_URL: 'https://example.test',
    });
    expect(parsed.PULSE_WEB_MONITOR_IDS).toBeUndefined();
    expect(
      parseEnv(MonitoringEnvSchema, { ...monitoring, MODE: 'apply', ENABLE_DB_BACKUP: 'true' }, 'm'),
    ).toMatchObject({
      MODE: 'apply',
      ENABLE_DB_BACKUP: true,
    });
  });

  it('refuses a non-Pulse key, plain http and unknown modes, naming keys only', () => {
    for (const bad of [
      { PULSE_MONITORS_API_KEY: 'sk_live_should_not_print' },
      { PULSE_MCP_URL: 'http://pulse.example.test/api/mcp' },
      { MODE: 'delete' },
    ]) {
      expect(() => parseEnv(MonitoringEnvSchema, { ...monitoring, ...bad }, 'monitoring')).toThrow(
        EnvValidationError,
      );
    }
    try {
      parseEnv(
        MonitoringEnvSchema,
        { ...monitoring, PULSE_MONITORS_API_KEY: 'sk_live_should_not_print' },
        'monitoring',
      );
    } catch (error) {
      expect((error as Error).message).toContain('PULSE_MONITORS_API_KEY');
      expect((error as Error).message).not.toContain('should_not_print');
    }
  });
});

describe('CI-shaped values', () => {
  it('treats an unset optional Variable ("" in CI) as not configured', () => {
    const parsed = parseEnv(
      WebEnvSchema,
      { ...web, PUBLIC_COMPANY_REA: '', PUBLIC_COMPANY_SHARE_CAPITAL: '' },
      'web',
    );
    expect(parsed.PUBLIC_COMPANY_REA).toBeUndefined();
    expect(parsed.PUBLIC_COMPANY_SHARE_CAPITAL).toBeUndefined();
    expect(optionalText.parse(' RM-123456 ')).toBe('RM-123456');
    expect(optionalText.safeParse('   ').success).toBe(false);
  });

  it('treats an unset or empty source repository URL as not configured and keeps it https', () => {
    expect(parseEnv(WebEnvSchema, web, 'web').PUBLIC_SOURCE_REPO_URL).toBeUndefined();
    expect(
      parseEnv(WebEnvSchema, { ...web, PUBLIC_SOURCE_REPO_URL: '' }, 'web').PUBLIC_SOURCE_REPO_URL,
    ).toBeUndefined();
    expect(
      parseEnv(WebEnvSchema, { ...web, PUBLIC_SOURCE_REPO_URL: 'https://code.example.test/org/repo/' }, 'web')
        .PUBLIC_SOURCE_REPO_URL,
    ).toBe('https://code.example.test/org/repo');
    for (const bad of ['http://code.example.test/org/repo', 'not a url', '   ']) {
      expect(optionalUrl.safeParse(bad).success, bad).toBe(false);
    }
  });

  it('accepts an Italian VAT id with or without IT and normalises it', () => {
    expect(italianVatId.parse('12345678901')).toBe('IT12345678901');
    expect(italianVatId.parse('IT12345678901')).toBe('IT12345678901');
    expect(
      parseEnv(WebEnvSchema, { ...web, PUBLIC_COMPANY_VAT_ID: '00000000000' }, 'web').PUBLIC_COMPANY_VAT_ID,
    ).toBe('IT00000000000');
    for (const bad of ['1234567890', 'DE123456789', 'IT1234567890A', '']) {
      expect(italianVatId.safeParse(bad).success, bad).toBe(false);
    }
  });

  it('tells a local dev site (loopback) from a real one', () => {
    for (const local of ['http://localhost:4321', 'http://127.0.0.1:4321/x', 'http://[::1]:4321'])
      expect(isLoopbackUrl(local), local).toBe(true);
    for (const remote of ['https://example.test', 'https://localhost.example.test', 'not a url', ''])
      expect(isLoopbackUrl(remote), remote).toBe(false);
  });
});
