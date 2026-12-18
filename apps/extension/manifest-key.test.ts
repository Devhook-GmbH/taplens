import { describe, expect, it } from 'vitest';
import { devManifestKey, withoutManifestKey } from './manifest-key';

const key = `MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA${'Q'.repeat(300)}IDAQAB`;

describe('dev manifest key (ADR-0056)', () => {
  it('pins the id of a local Chromium build only', () => {
    expect(devManifestKey({ browser: 'chrome', key, ci: false })).toEqual({ key });
    expect(devManifestKey({ browser: 'edge', key, ci: false })).toEqual({ key });
    // Firefox has its own add-on id (gecko.id) and warns about `key`.
    expect(devManifestKey({ browser: 'firefox', key, ci: false })).toEqual({});
    expect(devManifestKey({ browser: 'chrome', key: undefined, ci: false })).toEqual({});
    expect(devManifestKey({ browser: 'chrome', key: undefined, ci: true })).toEqual({});
  });

  it('refuses the key in CI, naming the variable but never its value', () => {
    expect(() => devManifestKey({ browser: 'chrome', key, ci: true })).toThrow(
      /TAPLENS_DEV_MANIFEST_KEY is for local unpacked builds only/,
    );
    try {
      devManifestKey({ browser: 'chrome', key, ci: true });
    } catch (error) {
      expect(String(error)).not.toContain(key);
    }
  });

  it('leaves the key out of a store package, and nothing else', () => {
    const manifest = { manifest_version: 3, name: '__MSG_extName__', key, permissions: ['storage'] };
    expect(JSON.parse(withoutManifestKey(JSON.stringify(manifest)) ?? 'null')).toEqual({
      manifest_version: 3,
      name: '__MSG_extName__',
      permissions: ['storage'],
    });
    expect(withoutManifestKey(JSON.stringify({ manifest_version: 3 }))).toBeNull();
  });
});
