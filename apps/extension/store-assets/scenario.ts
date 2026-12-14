import type { Deck, Match } from '@taplens/shared';
import { createBackup } from '@taplens/shared';
import { seedArchetypes } from '../src/lib/archetypes/seed';

/**
 * Deterministic, anonymised data for the store screenshots: no real player, no recorded game, no
 * username or id. Card names are public Oracle names; ids come from a seeded generator, so every
 * run produces the same database and the same frames.
 */

/** Mulberry32: tiny seeded PRNG (same sequence on every run). */
export const prng = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const uuidFrom = (rand: () => number) => {
  const hex = Array.from({ length: 32 }, () => Math.floor(rand() * 16).toString(16));
  hex[12] = '4';
  hex[16] = ((Number.parseInt(hex[16] ?? '0', 16) & 0x3) | 0x8).toString(16);
  const s = hex.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
};

// ── The player's decks ────────────────────────────────────────────────────────────────────────

type Entry = readonly [name: string, count: number];

/** The deck the player is on in the tracked match (60 cards, Pauper). */
export const KULDOTHA_MAIN: readonly Entry[] = [
  ['Monastery Swiftspear', 4],
  ['Goblin Bushwhacker', 4],
  ['Burning-Tree Emissary', 2],
  ['Ornithopter', 4],
  ['Experimental Synthesizer', 4],
  ['Kuldotha Rebirth', 4],
  ['Galvanic Blast', 4],
  ['Lightning Bolt', 4],
  ['Chain Lightning', 4],
  ['Fireblast', 4],
  ['Reckless Impulse', 4],
  ['Great Furnace', 4],
  ['Mountain', 14],
];
const KULDOTHA_SIDE: readonly Entry[] = [
  ['Pyroblast', 4],
  ['Electrickery', 3],
  ['Smash to Smithereens', 3],
  ['Molten Rain', 3],
  ['Fiery Cannonade', 2],
];
const TERROR_MAIN: readonly Entry[] = [
  ['Tolarian Terror', 4],
  ['Gurmag Angler', 3],
  ['Ninja of the Deep Hours', 4],
  ['Brainstorm', 4],
  ['Ponder', 4],
  ['Preordain', 4],
  ['Consider', 4],
  ['Counterspell', 4],
  ['Snuff Out', 3],
  ['Cast Down', 3],
  ['Deprive', 2],
  ['Thought Scour', 3],
  ['Island', 12],
  ['Swamp', 3],
  ['Ash Barrens', 2],
  ['Dimir Guildgate', 1],
];
const TERROR_SIDE: readonly Entry[] = [
  ['Hydroblast', 3],
  ['Duress', 3],
  ['Nihil Spellbomb', 2],
  ['Annul', 2],
  ['Dead Weight', 3],
  ['Pestilence', 2],
];

const entries = (list: readonly Entry[]) => list.map(([name, count]) => ({ name, count }));
const total = (list: readonly Entry[]) => list.reduce((sum, [, n]) => sum + n, 0);
if (total(KULDOTHA_MAIN) !== 60 || total(TERROR_MAIN) !== 60) throw new Error('decks must hold 60 cards');

const rand = prng(0x7a91);
const AT = '2026-11-02T18:00:00.000Z';
export const DECKS: readonly Deck[] = [
  {
    id: uuidFrom(rand),
    name: 'Kuldotha Red',
    format: 'pauper',
    archetypeId: 'pauper-kuldotha-red',
    mainboard: entries(KULDOTHA_MAIN),
    sideboard: entries(KULDOTHA_SIDE),
    createdAt: AT,
    updatedAt: AT,
  },
  {
    id: uuidFrom(rand),
    name: 'Dimir Terror',
    format: 'pauper',
    archetypeId: 'pauper-dimir-terror',
    mainboard: entries(TERROR_MAIN),
    sideboard: entries(TERROR_SIDE),
    createdAt: AT,
    updatedAt: AT,
  },
];
export const ACTIVE_DECK = DECKS[0] as Deck;

/** Guide for the tracked matchup (Kuldotha Red vs Dimir Terror); notes in the screenshot language. */
export const GUIDE = {
  opponentArchetypeId: 'pauper-dimir-terror',
  inText: '4 Pyroblast',
  outText: '2 Burning-Tree Emissary\n2 Reckless Impulse',
} as const;

// ── History for the dashboard ───────────────────────────────────────────────────────────────────

/** Opponent field the player met, with how often and how well they did (deterministic). */
const FIELD: ReadonlyArray<readonly [archetypeId: string | undefined, weight: number, winRate: number]> = [
  ['pauper-affinity', 9, 0.46],
  ['pauper-dimir-terror', 8, 0.58],
  ['pauper-elves', 6, 0.67],
  ['pauper-bogles', 5, 0.62],
  ['pauper-faeries', 5, 0.5],
  ['pauper-familiars', 3, 0.72],
  ['pauper-kuldotha-red', 4, 0.45],
  [undefined, 2, 0.5],
];

const signatureOf = (id: string | undefined) =>
  seedArchetypes.find((a) => a.id === id)?.signature.map((c) => c.name) ?? ['Island', 'Mountain'];

const pick = <T>(r: () => number, items: readonly T[]): T => items[Math.floor(r() * items.length)] as T;

/** 44 matches over six weeks (Nov 2 – Dec 13, 2026), two decks, Bo3. */
export const historyMatches = (): Match[] => {
  const r = prng(0x51de);
  const weights = FIELD.reduce((sum, [, w]) => sum + w, 0);
  const matches: Match[] = [];
  const start = Date.parse('2026-11-02T19:00:00.000Z');
  for (let i = 0; i < 44; i++) {
    let roll = r() * weights;
    const [archetypeId, , winRate] =
      FIELD.find(([, w]) => {
        roll -= w;
        return roll < 0;
      }) ?? (FIELD[0] as (typeof FIELD)[number]);
    const deck = (r() < 0.7 ? DECKS[0] : DECKS[1]) as Deck;
    const won = r() < winRate;
    const seen = signatureOf(archetypeId);
    const games: Match['games'] = [];
    let onThePlay = r() < 0.5;
    const results: Array<'win' | 'loss'> = won
      ? pick(r, [
          ['win', 'win'],
          ['loss', 'win', 'win'],
          ['win', 'loss', 'win'],
        ] as const).slice()
      : pick(r, [
          ['loss', 'loss'],
          ['win', 'loss', 'loss'],
          ['loss', 'win', 'loss'],
        ] as const).slice();
    results.forEach((result, g) => {
      games.push({
        number: g + 1,
        onThePlay,
        result,
        opponentCardsSeen: seen.filter(() => r() < 0.6).slice(0, 4),
      });
      onThePlay = result === 'loss'; // the loser chooses to play first
    });
    const startedAt = new Date(start + i * 22.5 * 3_600_000 + Math.floor(r() * 90) * 60_000);
    matches.push({
      id: uuidFrom(r),
      startedAt: startedAt.toISOString(),
      endedAt: new Date(startedAt.getTime() + (25 + Math.floor(r() * 30)) * 60_000).toISOString(),
      format: 'pauper',
      deckId: deck.id,
      ...(archetypeId ? { opponentArchetypeId: archetypeId } : {}),
      games,
      result: won ? 'win' : 'loss',
    });
  }
  return matches;
};

/** A backup file in the extension's own format: imported through the real `backup:import`. */
export const backupText = () =>
  JSON.stringify(createBackup(historyMatches(), [...DECKS], new Date('2026-12-14T09:00:00.000Z')));

// ── The tracked match: game-stream frames (protocol v1 shape, synthetic) ─────────────────────────

const VIEWER = '0';
const OPP = '1';
type Frame = Record<string, unknown>;
const ev = (payload: Frame): Frame => ({ type: 'GAME_EVENT', protocolVersion: 1, payload });

/** Card instances of the player's library for game 1: ids 1..60 in decklist order. */
const instances = KULDOTHA_MAIN.flatMap(([name, count]) => Array.from({ length: count }, () => name)).map(
  (name, i) => ({ id: i + 1, name }),
);
const firstId = (name: string, nth = 0) => {
  const found = instances.filter((c) => c.name === name)[nth];
  if (!found) throw new Error(`no instance of ${name}`);
  return found.id;
};

type Zone = 'hand' | 'battlefield' | 'graveyard';
const own = new Map<number, Zone>();
const libraryLeft = () => 60 - own.size;

const card = (id: number) => ({ id, name: instances[id - 1]?.name, ownerId: VIEWER });
const hidden = (n: number) => Array.from({ length: n }, () => ({ name: 'Hidden card', faceDown: true }));

let oppHand = 7;
const oppBattlefield: string[] = [];
const oppGraveyard: string[] = [];

const score = (gameNumber: number, wins: [number, number], over = false) => ({
  gameNumber,
  gamesPerMatch: 3,
  winsBySeat: wins,
  isMatchOver: over,
});

const fullState = (turn: number, active: string | null, gameNumber = 1): Frame => {
  const zone = (z: Zone) => [...own].filter(([, at]) => at === z).map(([id]) => card(id));
  const hand = zone('hand');
  return {
    type: 'GAME_STATE',
    protocolVersion: 1,
    payload: {
      status: 'ACTIVE',
      turnNumber: String(turn),
      activePlayerId: active,
      matchScore: score(gameNumber, [0, 0]),
      players: [
        {
          id: VIEWER,
          librarySize: libraryLeft(),
          handSize: hand.length,
          hand,
          battlefield: zone('battlefield'),
          graveyard: zone('graveyard'),
        },
        {
          id: OPP,
          librarySize: 60 - 7 - oppBattlefield.length - oppGraveyard.length,
          handSize: oppHand,
          hand: hidden(oppHand),
          battlefield: oppBattlefield.map((name, i) => ({ id: 500 + i, name, ownerId: OPP })),
          graveyard: oppGraveyard.map((name, i) => ({ id: 600 + i, name, ownerId: OPP })),
        },
      ],
    },
  };
};

const draw = (name: string, nth = 0) => {
  const id = firstId(name, nth);
  own.set(id, 'hand');
  return id;
};
const viewerPlays = (name: string, to: 'Battlefield' | 'Graveyard', nth = 0): Frame[] => {
  const id = firstId(name, nth);
  own.set(id, to === 'Battlefield' ? 'battlefield' : 'graveyard');
  return [
    ev({
      type: 'CARD_ZONE_CHANGE',
      cardName: name,
      cardId: id,
      fromZone: 'Hand',
      toZone: to,
      zoneOwnerIndex: VIEWER,
    }),
  ];
};
const opponentPlays = (name: string, kind: 'land' | 'permanent' | 'spell'): Frame[] => {
  oppHand -= 1;
  if (kind === 'spell') oppGraveyard.push(name);
  else oppBattlefield.push(name);
  return [
    ev({ type: kind === 'land' ? 'LAND_PLAYED' : 'SPELL_CAST', playerIndex: OPP, cardName: name }),
    ev({
      type: 'CARD_ZONE_CHANGE',
      cardName: name,
      fromZone: kind === 'land' ? 'Hand' : 'Stack',
      toZone: kind === 'spell' ? 'Graveyard' : 'Battlefield',
      zoneOwnerIndex: OPP,
    }),
  ];
};
const turn = (seat: string, n: number): Frame[] => {
  if (seat === OPP && n > 1) oppHand += 1;
  return [ev({ type: 'TURN_BEGAN', playerIndex: seat, turnNumber: n })];
};

/**
 * Game 1, on the play, up to the opponent's turn 6: what the opponent showed so far, and the
 * player's own hand and board (draw odds are exact in game 1 only, ADR-0016).
 */
export const game1Frames = (): Frame[] => {
  own.clear();
  oppHand = 7;
  oppBattlefield.length = 0;
  oppGraveyard.length = 0;
  for (const [name, nth] of [
    ['Mountain', 0],
    ['Great Furnace', 0],
    ['Monastery Swiftspear', 0],
    ['Kuldotha Rebirth', 0],
    ['Ornithopter', 0],
    ['Lightning Bolt', 0],
    ['Fireblast', 0],
  ] as const)
    draw(name, nth);
  const frames: Frame[] = [
    fullState(0, null),
    ev({ type: 'GAME_STARTED', playerIndex: VIEWER }),
    ev({ type: 'HAND_KEPT', playerIndex: VIEWER, amount: 7 }),
    ev({ type: 'HAND_KEPT', playerIndex: OPP, amount: 7 }),
    ...turn(VIEWER, 1),
    ...viewerPlays('Mountain', 'Battlefield'),
    ...viewerPlays('Monastery Swiftspear', 'Battlefield'),
    fullState(1, VIEWER),
    ...turn(OPP, 2),
    ...opponentPlays('Island', 'land'),
    ...opponentPlays('Preordain', 'spell'),
    ...turn(VIEWER, 3),
  ];
  draw('Chain Lightning');
  frames.push(
    ...viewerPlays('Great Furnace', 'Battlefield'),
    ...viewerPlays('Ornithopter', 'Battlefield'),
    ...viewerPlays('Lightning Bolt', 'Graveyard'),
    fullState(3, VIEWER),
    ...turn(OPP, 4),
    ...opponentPlays('Swamp', 'land'),
    ...opponentPlays('Counterspell', 'spell'),
    ...turn(VIEWER, 5),
  );
  draw('Mountain', 1);
  frames.push(
    ...viewerPlays('Mountain', 'Battlefield', 1),
    ...viewerPlays('Kuldotha Rebirth', 'Graveyard'),
    fullState(5, VIEWER),
    ...turn(OPP, 6),
    ...opponentPlays('Island', 'land'),
    ...opponentPlays('Tolarian Terror', 'permanent'),
    fullState(6, OPP),
  );
  return frames;
};

/** Game 1 ends (the player wins), game 2 is about to start: the sideboard moment. */
export const betweenGamesFrames = (): Frame[] => [
  ...turn(VIEWER, 7),
  ...viewerPlays('Fireblast', 'Graveyard'),
  ev({ type: 'GAME_OUTCOME', playerIndex: VIEWER, turnNumber: 7 }),
  {
    type: 'GAME_STATE',
    protocolVersion: 1,
    payload: { status: 'ACTIVE', turnNumber: '0', activePlayerId: null, matchScore: score(2, [1, 0]) },
  },
];

/** Games 2 and 3 (2–1 for the player), then the match is over: the archetype question. */
export const restOfMatchFrames = (): Frame[] => {
  oppHand = 7;
  const frames: Frame[] = [
    ev({ type: 'GAME_STARTED', playerIndex: OPP }),
    ev({ type: 'HAND_KEPT', playerIndex: VIEWER, amount: 7 }),
    ev({ type: 'HAND_KEPT', playerIndex: OPP, amount: 7 }),
    ...turn(OPP, 1),
    ...opponentPlays('Island', 'land'),
    ...opponentPlays('Ponder', 'spell'),
    ...turn(OPP, 3),
    ...opponentPlays('Spellstutter Sprite', 'permanent'),
    ...turn(OPP, 5),
    ...opponentPlays('Brainstorm', 'spell'),
    ev({ type: 'GAME_OUTCOME', playerIndex: OPP, turnNumber: 8 }),
    {
      type: 'GAME_STATE',
      protocolVersion: 1,
      payload: { status: 'ACTIVE', turnNumber: '0', activePlayerId: null, matchScore: score(3, [1, 1]) },
    },
    ev({ type: 'GAME_STARTED', playerIndex: VIEWER }),
    ev({ type: 'HAND_KEPT', playerIndex: VIEWER, amount: 7 }),
    ev({ type: 'HAND_KEPT', playerIndex: OPP, amount: 7 }),
    ...turn(VIEWER, 1),
    ...turn(OPP, 2),
    ...opponentPlays('Island', 'land'),
    ...opponentPlays('Gurmag Angler', 'permanent'),
    ev({ type: 'GAME_OUTCOME', playerIndex: VIEWER, turnNumber: 6 }),
    {
      type: 'GAME_OVER',
      protocolVersion: 1,
      payload: {
        status: 'COMPLETE',
        turnNumber: '6',
        activePlayerId: VIEWER,
        matchScore: score(3, [2, 1], true),
      },
    },
  ];
  return frames;
};
