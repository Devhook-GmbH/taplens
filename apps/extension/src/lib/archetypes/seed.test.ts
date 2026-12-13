import { ArchetypeSchema, SignatureArchetypeEstimator } from '@taplens/shared';
import { describe, expect, it } from 'vitest';
import { seedArchetypes } from './seed';

describe('seed archetype catalogue', () => {
  it('is schema-valid, with unique ids prefixed by their format', () => {
    for (const a of seedArchetypes) {
      expect(ArchetypeSchema.parse(a)).toEqual(a);
      expect(a.id.startsWith(`${a.format}-`)).toBe(true);
    }
    expect(new Set(seedArchetypes.map((a) => a.id)).size).toBe(seedArchetypes.length);
    expect(new Set(seedArchetypes.map((a) => a.format))).toEqual(
      new Set(['modern', 'pauper', 'premodern', 'legacy', 'pioneer']),
    );
  });

  it('identifies archetypes from their signature cards', () => {
    const estimator = new SignatureArchetypeEstimator(seedArchetypes);
    expect(estimator.estimate(['Myr Enforcer', 'Thoughtcast', 'Frogmite'])[0]?.archetypeId).toBe(
      'pauper-affinity',
    );
    expect(estimator.estimate(['Goblin Lackey', 'Goblin Matron'])[0]?.archetypeId).toBe('premodern-goblins');
    expect(estimator.estimate(['Urza’s Tower', 'Urza’s Mine', 'Karn Liberated'])[0]?.archetypeId).toBe(
      'modern-tron',
    );
  });
});
