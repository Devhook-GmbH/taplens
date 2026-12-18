import { describe, expect, it } from 'vitest';
import { availableUpdate, isNewerVersion, storeListingUrl } from './available-update';

const ID = 'abcdefghijklmnopabcdefghijklmnop';

describe('isNewerVersion', () => {
  it.each([
    ['0.6.0', '0.5.0'],
    ['0.5.1', '0.5.0'],
    ['1.0.0', '0.99.99'],
    ['0.10.0', '0.9.0'], // numeric, not lexical
    ['0.5.0.1', '0.5.0'],
  ])('%s is newer than %s', (candidate, current) => {
    expect(isNewerVersion(candidate, current)).toBe(true);
  });

  it.each([
    ['0.5.0', '0.5.0'],
    ['0.5', '0.5.0'],
    ['0.4.9', '0.5.0'],
    ['0.9.0', '0.10.0'],
  ])('%s is not newer than %s', (candidate, current) => {
    expect(isNewerVersion(candidate, current)).toBe(false);
  });

  it.each(['', 'v0.6.0', '0.6.0-beta', '1.2.3.4.5', '01.0', '0..1', '999999.0', ' 0.6.0'])(
    'rejects the malformed version %j',
    (candidate) => {
      expect(isNewerVersion(candidate, '0.5.0')).toBe(false);
    },
  );
});

describe('availableUpdate', () => {
  it('returns the stored version only while it is ahead of the running one', () => {
    expect(availableUpdate('0.6.0', '0.5.0')).toBe('0.6.0');
    // After the update installed, the stale record hides itself.
    expect(availableUpdate('0.6.0', '0.6.0')).toBeNull();
    expect(availableUpdate('0.6.0', '0.7.0')).toBeNull();
  });

  it.each([null, undefined, 6, { version: '0.6.0' }, ['0.6.0']])('ignores the stored value %j', (stored) => {
    expect(availableUpdate(stored, '0.5.0')).toBeNull();
  });
});

describe('storeListingUrl', () => {
  it('links a Chrome Web Store install to its own listing', () => {
    expect(storeListingUrl({ update_url: 'https://clients2.google.com/service/update2/crx' }, ID)).toBe(
      `https://chromewebstore.google.com/detail/${ID}`,
    );
  });

  it('links an Edge Add-ons install to its own listing', () => {
    expect(
      storeListingUrl({ update_url: 'https://edge.microsoft.com/extensionwebstorebase/v1/crx' }, ID),
    ).toBe(`https://microsoftedge.microsoft.com/addons/detail/${ID}`);
  });

  it.each([
    [{}, ID], // unpacked or Firefox: no update server
    [{ update_url: 'https://updates.example.com/crx' }, ID], // self-hosted
    [{ update_url: 'http://clients2.google.com/service/update2/crx' }, ID],
    [{ update_url: 'not a url' }, ID],
    [{ update_url: 42 }, ID],
    [{ update_url: 'https://clients2.google.com/service/update2/crx' }, 'not-an-id'],
    [{ update_url: 'https://clients2.google.com/service/update2/crx' }, '{1234-5678}'],
    [{ update_url: 'https://constructor/' }, ID], // no prototype keys
  ])('gives no link for %j', (manifest, id) => {
    expect(storeListingUrl(manifest, id)).toBeNull();
  });
});
