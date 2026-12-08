import { describe, expect, it, vi } from 'vitest';
import { hasTechnicalDataConsent } from './firefox-consent';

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
