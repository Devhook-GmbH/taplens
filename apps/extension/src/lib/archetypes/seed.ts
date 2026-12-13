import type { Archetype } from '@taplens/shared';

/**
 * Bundled seed catalogue so the extension works fully offline. The backend will publish an
 * updated, versioned catalogue (see docs/roadmap.md); the estimator interface stays the same.
 */
export const seedArchetypes: Archetype[] = [
  {
    id: 'modern-burn',
    name: 'Burn',
    format: 'modern',
    signature: [
      { name: 'Goblin Guide', weight: 1 },
      { name: 'Lava Spike', weight: 1 },
      { name: 'Rift Bolt', weight: 0.9 },
      { name: 'Boros Charm', weight: 0.8 },
      { name: 'Lightning Bolt', weight: 0.4 },
    ],
  },
  {
    id: 'modern-izzet-prowess',
    name: 'Izzet Prowess',
    format: 'modern',
    signature: [
      { name: 'Monastery Swiftspear', weight: 0.8 },
      { name: 'Expressive Iteration', weight: 1 },
      { name: 'Spirebluff Canal', weight: 0.7 },
      { name: 'Lightning Bolt', weight: 0.3 },
    ],
  },
  {
    id: 'modern-amulet-titan',
    name: 'Amulet Titan',
    format: 'modern',
    signature: [
      { name: 'Amulet of Vigor', weight: 1 },
      { name: 'Primeval Titan', weight: 1 },
      { name: 'Urza’s Saga', weight: 0.5 },
    ],
  },
];
