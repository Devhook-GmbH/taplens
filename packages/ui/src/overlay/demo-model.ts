import type { OverlayViewModel } from './types';

/**
 * Deterministic sample state used by the landing-page live demo, Storybook-style previews and
 * the extension's E2E fixture. Not real user data.
 */
const LIBRARY = 41;
const rows = (
  [
    ['Island', 9, 7],
    ['Counterspell', 4, 4],
    ['Consider', 4, 3],
    ['Memory Deluge', 3, 2],
    ['Brazen Borrower', 2, 1],
    ['Jace, the Mind Sculptor', 1, 0],
  ] as const
).map(([card, total, left]) => ({ card, total, left, nextDraw: left / LIBRARY }));

export const demoOverlayModel: OverlayViewModel = {
  status: 'in-game',
  gameNumber: 2,
  onThePlay: false,
  format: 'modern',
  deck: { name: 'Azorius Control', badge: { kind: 'synced' }, librarySize: LIBRARY, total: 60, rows },
  archetypes: [
    { id: 'izzet-prowess', name: 'Izzet Prowess', confidence: 0.72 },
    { id: 'boros-energy', name: 'Boros Energy', confidence: 0.14 },
    { id: 'mono-red', name: 'Mono-Red', confidence: 0.06 },
  ],
  opponentCards: [
    { name: 'Monastery Swiftspear', count: 2, signature: true },
    { name: 'Expressive Iteration', count: 1, signature: true },
    { name: 'Lightning Bolt', count: 1 },
    { name: 'Spirebluff Canal', count: 1, signature: true },
  ],
};

export const idleOverlayModel: OverlayViewModel = {
  status: 'idle',
  opponentCards: [],
  archetypes: [],
};
