import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { seedCatalogue } from './seed';
import { useCatalogueArchetypes } from './use-archetypes';

describe('useCatalogueArchetypes', () => {
  it('flattens the loaded catalogue', async () => {
    const load = async () => seedCatalogue;
    const { result } = renderHook(() => useCatalogueArchetypes(load));
    await waitFor(() => expect(result.current.length).toBeGreaterThan(40));
    expect(result.current.find((a) => a.id === 'modern-burn')?.format).toBe('modern');
  });

  it('stays empty for an invalid answer or a failing background', async () => {
    for (const load of [async () => ({ junk: true }), async () => Promise.reject(new Error('x'))]) {
      const { result } = renderHook(() => useCatalogueArchetypes(load));
      await new Promise((r) => setTimeout(r, 10));
      expect(result.current).toEqual([]);
    }
  });
});
