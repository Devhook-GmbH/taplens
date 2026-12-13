import { describe, expect, it } from 'vitest';
import { SignatureArchetypeEstimator } from '../domain/archetype-estimator.ts';
import type { Archetype } from '../schemas/archetype.ts';

const archetypes: Archetype[] = [
  {
    id: 'burn',
    name: 'Burn',
    format: 'modern',
    signature: [
      { name: 'Lightning Bolt', weight: 0.6 },
      { name: 'Goblin Guide', weight: 1 },
    ],
  },
  {
    id: 'prowess',
    name: 'Prowess',
    format: 'modern',
    signature: [
      { name: 'Lightning Bolt', weight: 0.4 },
      { name: 'Monastery Swiftspear', weight: 0.9 },
    ],
  },
];

describe('SignatureArchetypeEstimator', () => {
  const estimator = new SignatureArchetypeEstimator(archetypes);

  it('returns nothing without evidence', () => {
    expect(estimator.estimate([])).toEqual([]);
  });

  it('ranks archetypes by weighted evidence, case-insensitively and deduplicated', () => {
    const [first, second] = estimator.estimate(['lightning bolt', 'Goblin Guide', 'Goblin Guide']);
    expect(first?.archetypeId).toBe('burn');
    expect(first?.matchedCards).toEqual(['lightning bolt', 'goblin guide']);
    expect(second?.archetypeId).toBe('prowess');
    expect((first?.confidence ?? 0) + (second?.confidence ?? 0)).toBeLessThan(1);
  });

  it('ignores archetypes with zero score and respects the limit', () => {
    const result = estimator.estimate(['Monastery Swiftspear'], 1);
    expect(result).toHaveLength(1);
    expect(result[0]?.archetypeId).toBe('prowess');
  });
});
