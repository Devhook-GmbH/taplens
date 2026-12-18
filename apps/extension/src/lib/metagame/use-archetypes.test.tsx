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

  it('adds the player’s own deck names after the catalogue, valid ones only (ADR-0045)', async () => {
    const load = async () => seedCatalogue;
    const custom = async () => [
      { id: 'custom:modern:abc123', name: 'Jund Lands', format: 'modern' },
      { id: 'modern-not-custom', name: 'Forged', format: 'modern' },
    ];
    const { result } = renderHook(() => useCatalogueArchetypes(load, custom));
    await waitFor(() => expect(result.current.some((a) => a.id === 'custom:modern:abc123')).toBe(true));
    expect(result.current.find((a) => a.id === 'custom:modern:abc123')).toEqual({
      id: 'custom:modern:abc123',
      name: 'Jund Lands',
      format: 'modern',
      signature: [],
    });
    expect(result.current.some((a) => a.id === 'modern-not-custom')).toBe(false);
    // A failing list of names never costs the catalogue.
    const failing = renderHook(() =>
      useCatalogueArchetypes(load, async () => Promise.reject(new Error('x'))),
    );
    await waitFor(() => expect(failing.result.current.length).toBeGreaterThan(40));
  });

  it('stays empty for an invalid answer or a failing background', async () => {
    for (const load of [async () => ({ junk: true }), async () => Promise.reject(new Error('x'))]) {
      const { result } = renderHook(() => useCatalogueArchetypes(load));
      await new Promise((r) => setTimeout(r, 10));
      expect(result.current).toEqual([]);
    }
  });
});
