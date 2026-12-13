import { describe, expect, it, vi } from 'vitest';
import { hasTechnicalDataConsent, requestTechnicalDataConsent } from './firefox-consent';

describe('hasTechnicalDataConsent (Firefox data consent)', () => {
  it('asks for the technicalAndInteraction permission', async () => {
    const contains = vi.fn(async () => true);
    await expect(hasTechnicalDataConsent({ contains })).resolves.toBe(true);
    expect(contains).toHaveBeenCalledWith({ data_collection: ['technicalAndInteraction'] });
  });

  it('fails closed on denial, missing API or errors', async () => {
    await expect(hasTechnicalDataConsent({ contains: async () => false })).resolves.toBe(false);
    await expect(hasTechnicalDataConsent(undefined)).resolves.toBe(false);
    await expect(
      hasTechnicalDataConsent({ contains: () => Promise.reject(new TypeError('unknown permission')) }),
    ).resolves.toBe(false);
  });
});

describe('requestTechnicalDataConsent (opt-in click on Firefox)', () => {
  const contains = async () => false;

  it('requests the technicalAndInteraction permission and reports the answer', async () => {
    const request = vi.fn(async () => true);
    await expect(requestTechnicalDataConsent({ contains, request })).resolves.toBe(true);
    expect(request).toHaveBeenCalledWith({ data_collection: ['technicalAndInteraction'] });
    await expect(requestTechnicalDataConsent({ contains, request: async () => false })).resolves.toBe(false);
  });

  it('fails closed without the API, on rejection or on a synchronous throw', async () => {
    await expect(requestTechnicalDataConsent(undefined)).resolves.toBe(false);
    await expect(requestTechnicalDataConsent({ contains })).resolves.toBe(false);
    await expect(
      requestTechnicalDataConsent({ contains, request: () => Promise.reject(new Error('no user gesture')) }),
    ).resolves.toBe(false);
    await expect(
      requestTechnicalDataConsent({
        contains,
        request: () => {
          throw new TypeError('unsupported');
        },
      }),
    ).resolves.toBe(false);
  });
});
