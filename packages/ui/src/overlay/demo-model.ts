import type { OverlayViewModel } from './types';

/**
 * Deterministic sample state used by the landing-page live demo, Storybook-style previews and
 * the extension's E2E fixture. Not real user data.
 */
export const demoOverlayModel: OverlayViewModel = {
  status: 'in-game',
  gameNumber: 2,
  onThePlay: false,
  librarySize: 41,
  archetypes: [
    { id: 'izzet-prowess', name: 'Izzet Prowess', confidence: 0.72 },
    { id: 'boros-energy', name: 'Boros Energy', confidence: 0.14 },
    { id: 'mono-red', name: 'Mono-Red', confidence: 0.06 },
  ],
  opponentCards: [
    { name: 'Monastery Swiftspear', count: 2 },
    { name: 'Lightning Bolt', count: 1 },
    { name: 'Expressive Iteration', count: 1 },
    { name: 'Spirebluff Canal', count: 1 },
  ],
  draws: [
    { card: 'Island', copiesLeft: 7, nextDraw: 7 / 41 },
    { card: 'Counterspell', copiesLeft: 4, nextDraw: 4 / 41 },
    { card: 'Consider', copiesLeft: 3, nextDraw: 3 / 41 },
    { card: 'Memory Deluge', copiesLeft: 2, nextDraw: 2 / 41 },
    { card: 'Brazen Borrower', copiesLeft: 1, nextDraw: 1 / 41 },
  ],
};

export const idleOverlayModel: OverlayViewModel = {
  status: 'idle',
  opponentCards: [],
  archetypes: [],
  draws: [],
};
