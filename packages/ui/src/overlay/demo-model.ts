import type { OverlayViewModel } from './types';

/**
 * Deterministic sample state used by the landing-page live demo, Storybook-style previews and
 * the extension's E2E fixture. Not real user data.
 *
 * An iconic Modern matchup: Azorius (UW) Control against Mono-Red Aggro, game 2 on the draw, turn 5
 * (13 cards out of the library: 7 in the opening hand, 5 draws, 1 land fetched by Flooded Strand),
 * after siding out Memory Deluge and Jace for Sanctifier en-Vec and Timely Reinforcements: the
 * player's saved guide for the matchup, with its notes, shown from game 2 (ADR-0037).
 */
const LIBRARY = 47;
const rows = (
  [
    ['Counterspell', 4, 3],
    ['Hallowed Fountain', 4, 2],
    ['Prismatic Ending', 3, 2],
    ['Solitude', 3, 2],
    ['Supreme Verdict', 2, 1],
    ['Teferi, Time Raveler', 1, 0],
  ] as const
).map(([card, total, left]) => ({ card, total, left, nextDraw: left / LIBRARY }));

export const demoOverlayModel: OverlayViewModel = {
  status: 'in-game',
  gameNumber: 2,
  onThePlay: false,
  format: 'modern',
  deck: { name: 'Azorius Control', badge: { kind: 'synced' }, librarySize: LIBRARY, total: 60, rows },
  archetypes: [
    { id: 'mono-red', name: 'Mono-Red Aggro', confidence: 0.84 },
    { id: 'boros-energy', name: 'Boros Energy', confidence: 0.09 },
    { id: 'izzet-prowess', name: 'Izzet Prowess', confidence: 0.04 },
  ],
  opponentCards: [
    { name: 'Lightning Bolt', count: 3 },
    { name: 'Monastery Swiftspear', count: 2, signature: true },
    { name: 'Goblin Guide', count: 1, signature: true },
    { name: 'Slickshot Show-Off', count: 1, signature: true },
    { name: 'Lava Spike', count: 2, signature: true, earlier: [1] },
  ],
  sideboard: {
    archetype: 'Mono-Red Aggro',
    guide: {
      in: [
        { name: 'Sanctifier en-Vec', count: 2 },
        { name: 'Timely Reinforcements', count: 1 },
      ],
      out: [
        { name: 'Memory Deluge', count: 2 },
        { name: 'Jace, the Mind Sculptor', count: 1 },
      ],
      notes: 'Keep two-landers with Prismatic Ending. Save Solitude for Slickshot.',
    },
  },
};

export const idleOverlayModel: OverlayViewModel = {
  status: 'idle',
  opponentCards: [],
  archetypes: [],
};
