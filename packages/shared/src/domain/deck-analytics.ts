import { cardFaceKeys, cardKey } from '../metagame/card-key.ts';
import type { CardEntry } from '../schemas/card.ts';
import type { Deck } from '../schemas/deck.ts';
import type { GameResult, Match } from '../schemas/match.ts';
import { revisionList } from './deck-lists.ts';

/*
 * Deck deep-dive analytics: card-level and game-level win rates of one deck, each with its sample
 * size and a 95% Wilson score interval, so a small sample never reads as a finding. Pure: the
 * dashboard renders what these functions return.
 *
 * Unit = one game (play/draw, mulligans and the cards in hand all change game by game); a card
 * counts once per game whatever its copies. Win rate = wins / (wins + losses): draws are counted
 * apart and left out, as everywhere else in TapLens (stats.ts).
 *
 * Card data per game (Game in schemas/match.ts, captured by endstep/opening-hand.ts, ADR-0058):
 * - "in hand" (17Lands GIH) = `ownCardsInHand`: the kept opening hand plus every card that went
 *   through the hand since (drawn, or put there). Never a hand mulliganed away or a card bottomed.
 * - `openingHand` (OH WR) and `mulligans` (the mulligan curve), recorded with it.
 * - Older games kept only `ownCardsSeen`: own cards seen anywhere outside the library, from the
 *   deal on — wider (fetched or tutored cards, and the cards of a hand mulliganed away or put back,
 *   which biases it toward losses). They count for card stats only when the caller asks, apart.
 * Games with no card data are left out of card stats, never counted as "not drawn".
 */

/** z for a two-sided 95% interval. */
export const Z_95 = 1.959963984540054;
/** Below this many decided games a rate is a hint, not a finding (shown muted). */
export const LOW_SAMPLE = 10;
/** From this many decided games on, a rate is reported with high confidence. */
export const HIGH_SAMPLE = 30;

export type Confidence = 'low' | 'medium' | 'high';

export interface Interval {
  readonly low: number;
  readonly high: number;
}

export interface RateStat {
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  /** Decided games (wins + losses): the sample behind the rate and its interval. */
  readonly n: number;
  /** wins / n; null without a decided game. */
  readonly rate: number | null;
  /** 95% Wilson score interval; null without a decided game. */
  readonly interval: Interval | null;
  readonly confidence: Confidence;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * Wilson score interval for `wins` successes out of `n` trials. Unlike the normal approximation it
 * stays inside [0, 1] and is honest at 0/n and n/n, which small personal samples hit all the time.
 */
export const wilsonInterval = (wins: number, n: number, z: number = Z_95): Interval | null => {
  if (n <= 0) return null;
  const p = wins / n;
  const z2 = z * z;
  const denominator = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denominator;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denominator;
  // At 0/n and n/n the bound is exactly 0 / 1 in theory: never let rounding say 99.99…%.
  return {
    low: wins <= 0 ? 0 : clamp01(center - half),
    high: wins >= n ? 1 : clamp01(center + half),
  };
};

export const confidenceOf = (n: number): Confidence =>
  n >= HIGH_SAMPLE ? 'high' : n >= LOW_SAMPLE ? 'medium' : 'low';

export const rateStat = (wins: number, losses: number, draws = 0): RateStat => {
  const n = wins + losses;
  return {
    wins,
    losses,
    draws,
    n,
    rate: n === 0 ? null : wins / n,
    interval: wilsonInterval(wins, n),
    confidence: confidenceOf(n),
  };
};

/**
 * 95% interval of the difference of two independent rates (a − b), Newcombe's hybrid score method
 * (method 10) built on both Wilson intervals. Null when either side has no decided game.
 */
export const differenceInterval = (a: RateStat, b: RateStat): Interval | null => {
  if (a.rate === null || b.rate === null || !a.interval || !b.interval) return null;
  const delta = a.rate - b.rate;
  return {
    low: delta - Math.sqrt((a.rate - a.interval.low) ** 2 + (b.interval.high - b.rate) ** 2),
    high: delta + Math.sqrt((a.interval.high - a.rate) ** 2 + (b.rate - b.interval.low) ** 2),
  };
};

class Tally {
  wins = 0;
  losses = 0;
  draws = 0;
  add(result: GameResult): void {
    if (result === 'win') this.wins++;
    else if (result === 'loss') this.losses++;
    else this.draws++;
  }
  stat(): RateStat {
    return rateStat(this.wins, this.losses, this.draws);
  }
}

/** One finished game of the deck, as the analytics read it. Card names are the deck's own spelling. */
export interface GameSample {
  readonly matchId: string;
  /** Game number in its match: 1 = before sideboarding. */
  readonly number: number;
  readonly onThePlay: boolean;
  readonly result: GameResult;
  /** The opponent archetype of the match; null = not known. */
  readonly archetypeId: string | null;
  /** The deck's cards in this game's library; null = unknown (sideboarding not seen). */
  readonly inDeck: ReadonlySet<string> | null;
  /** The deck's cards in hand this game (see `source`); null = no card data for this game. */
  readonly inHand: ReadonlySet<string> | null;
  /** Where `inHand` comes from: the hand itself, or an older game's wider "cards seen" record. */
  readonly source: 'hand' | 'seen' | null;
  /** The cards of the hand kept; null = not recorded. */
  readonly openingHand: ReadonlySet<string> | null;
  /** Mulligans taken before keeping; null = not recorded. */
  readonly mulligans: number | null;
  /** Cards in the hand kept (7 = no mulligan); null = not recorded. */
  readonly keptSize: number | null;
  /** Lands in the hand kept (ADR-0062); null = hand not recorded, or one of its cards not known. */
  readonly openingLands: number | null;
}

/**
 * Resolves any spelling of a card ("Fire/Ice", a double-faced card by its back face, typographic
 * apostrophes) to the deck's own name for it, the first list naming it winning.
 */
const nameResolver = (lists: readonly (readonly CardEntry[])[]) => {
  const byKey = new Map<string, string>();
  for (const list of lists)
    for (const { name } of list) if (!byKey.has(cardKey(name))) byKey.set(cardKey(name), name);
  for (const list of lists)
    for (const { name } of list)
      for (const key of cardFaceKeys(name)) if (!byKey.has(key)) byKey.set(key, name);
  return (name: string): string | undefined =>
    byKey.get(cardKey(name)) ??
    cardFaceKeys(name)
      .map((k) => byKey.get(k))
      .find(Boolean);
};

/**
 * The deck's finished games (each with a result), oldest match first. The library of a game is the
 * list the match was played with (its revision) and, after game 1, that list with the recorded
 * sideboarding applied; a game after the first whose sideboarding was not recorded has an unknown
 * library. Cards seen that belong to no list of the deck (tokens, a spelling never matched) are
 * dropped; a deck card seen is always in that game's library.
 */
export const deckGameSamples = (
  deck: Deck,
  matches: readonly Match[],
  /** Is this own card a land (landLookup)? undefined = not known: that hand's lands are not counted. */
  isLand: (name: string) => boolean | undefined = () => undefined,
): GameSample[] => {
  const revisions = deck.revisions ?? [];
  const resolve = nameResolver([deck.mainboard, deck.sideboard, ...revisions.map((r) => r.added)]);
  const resolveAll = (names: readonly string[]): Set<string> => {
    const out = new Set<string>();
    for (const name of names) {
      const own = resolve(name);
      if (own) out.add(own);
    }
    return out;
  };
  const samples: GameSample[] = [];
  const own = matches
    .filter((m) => m.deckId === deck.id)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id));
  for (const match of own) {
    const revision = revisions.find((r) => r.id === match.deckRevisionId);
    const main = new Map<string, number>();
    for (const { name, count } of revisionList(deck, revision)) {
      const key = resolve(name) ?? name;
      main.set(key, (main.get(key) ?? 0) + count);
    }
    for (const game of match.games) {
      if (!game.result) continue;
      let inDeck: Set<string> | null;
      if (game.number === 1) inDeck = new Set([...main].filter(([, n]) => n > 0).map(([k]) => k));
      else if (!game.sideboardPlan) inDeck = null;
      else {
        const counts = new Map(main);
        for (const { name, count } of game.sideboardPlan.in) {
          const key = resolve(name) ?? name;
          counts.set(key, (counts.get(key) ?? 0) + count);
        }
        for (const { name, count } of game.sideboardPlan.out) {
          const key = resolve(name) ?? name;
          counts.set(key, (counts.get(key) ?? 0) - count);
        }
        inDeck = new Set([...counts].filter(([, n]) => n > 0).map(([k]) => k));
      }
      const openingHand = game.openingHand?.length ? resolveAll(game.openingHand.map((e) => e.name)) : null;
      const source = game.ownCardsInHand?.length ? 'hand' : game.ownCardsSeen?.length ? 'seen' : null;
      const inHand =
        source === null
          ? null
          : resolveAll((game.ownCardsInHand ?? game.ownCardsSeen ?? []).map((e) => e.name));
      if (inHand && openingHand) for (const name of openingHand) inHand.add(name);
      if (inHand && inDeck) for (const name of inHand) inDeck.add(name);
      const mulligans = game.mulligans ?? null;
      const handSize = game.openingHand?.reduce((n, e) => n + e.count, 0);
      const kinds = game.openingHand?.length
        ? game.openingHand.map((e) => [isLand(e.name), e.count] as const)
        : null;
      const openingLands = kinds?.every(([land]) => land !== undefined)
        ? kinds.reduce((n, [land, count]) => n + (land ? count : 0), 0)
        : null;
      samples.push({
        matchId: match.id,
        number: game.number,
        onThePlay: game.onThePlay,
        result: game.result,
        archetypeId: match.opponentArchetypeId ?? null,
        inDeck,
        inHand,
        source,
        openingHand,
        mulligans,
        // The hand kept: counted when recorded, else 7 minus the mulligans (London mulligan).
        keptSize: handSize ?? (mulligans === null ? null : Math.max(0, 7 - mulligans)),
        openingLands,
      });
    }
  }
  return samples;
};

export interface GameFilter {
  /** 'g1' = game 1 only (no sideboarding), 'post' = games after sideboarding. */
  readonly games: 'all' | 'g1' | 'post';
  readonly side: 'all' | 'play' | 'draw';
}

export const ALL_GAMES: GameFilter = { games: 'all', side: 'all' };

export const filterGames = (samples: readonly GameSample[], filter: GameFilter): GameSample[] =>
  samples.filter(
    (g) =>
      (filter.games === 'all' || (filter.games === 'g1') === (g.number === 1)) &&
      (filter.side === 'all' || (filter.side === 'play') === g.onThePlay),
  );

export interface CardPerformance {
  readonly name: string;
  /** Games with the card in hand: opening hand or drawn (17Lands GIH WR). */
  readonly inHand: RateStat;
  /** Games with the card in the library but never in hand (17Lands GNS / ND WR). */
  readonly notInHand: RateStat;
  /** Games with the card in the kept hand (OH WR); null when no game has its opening hand recorded. */
  readonly openingHand: RateStat | null;
  /**
   * In hand WR − Not in hand WR (17Lands IWD); null until both sides have LOW_SAMPLE decided games,
   * so an early streak never shows as an effect.
   */
  readonly delta: number | null;
  /** 95% interval of `delta` (Newcombe); null with `delta`. */
  readonly deltaInterval: Interval | null;
  /** How far the "in hand" sample can be trusted (rows below LOW_SAMPLE are shown muted). */
  readonly confidence: Confidence;
}

export interface CardTable {
  readonly cards: readonly CardPerformance[];
  /** Games given; those counted for card stats; those with the opening hand recorded. */
  readonly games: number;
  readonly withCards: number;
  readonly withOpeningHand: number;
  /** Older games with only the wider "cards seen" record (counted only with `includeSeen`). */
  readonly seenOnly: number;
}

/**
 * Per-card win rates over the given games, the most often in hand first. A game counts for a card
 * only when its cards were recorded; "not in hand" also needs the card known in that game's library.
 * `includeSeen`: count older games by their wider "cards seen" record too (off by default).
 */
export const cardPerformance = (
  samples: readonly GameSample[],
  options: { readonly includeSeen?: boolean } = {},
): CardTable => {
  const tallies = new Map<string, { inHand: Tally; notInHand: Tally; opening: Tally }>();
  const tally = (name: string) => {
    let t = tallies.get(name);
    if (!t) {
      t = { inHand: new Tally(), notInHand: new Tally(), opening: new Tally() };
      tallies.set(name, t);
    }
    return t;
  };
  let withCards = 0;
  let withOpeningHand = 0;
  let seenOnly = 0;
  for (const game of samples) {
    if (game.source === 'seen') seenOnly++;
    if (game.openingHand) {
      withOpeningHand++;
      for (const name of game.openingHand) tally(name).opening.add(game.result);
    }
    const inHand = game.inHand;
    if (!inHand || (game.source === 'seen' && options.includeSeen !== true)) continue;
    withCards++;
    for (const name of inHand) tally(name).inHand.add(game.result);
    for (const name of game.inDeck ?? []) if (!inHand.has(name)) tally(name).notInHand.add(game.result);
  }
  const cards = [...tallies]
    .filter(
      ([, t]) =>
        t.inHand.wins +
          t.inHand.losses +
          t.inHand.draws +
          t.notInHand.wins +
          t.notInHand.losses +
          t.notInHand.draws >
        0,
    )
    .map(([name, t]): CardPerformance => {
      const inHand = t.inHand.stat();
      const notInHand = t.notInHand.stat();
      const enough = inHand.n >= LOW_SAMPLE && notInHand.n >= LOW_SAMPLE;
      return {
        name,
        inHand,
        notInHand,
        openingHand: withOpeningHand > 0 ? t.opening.stat() : null,
        delta:
          enough && inHand.rate !== null && notInHand.rate !== null ? inHand.rate - notInHand.rate : null,
        deltaInterval: enough ? differenceInterval(inHand, notInHand) : null,
        confidence: inHand.confidence,
      };
    });
  cards.sort((a, b) => b.inHand.n - a.inHand.n || a.name.localeCompare(b.name));
  return { cards, games: samples.length, withCards, withOpeningHand, seenOnly };
};

export interface PlayDrawRates {
  readonly onThePlay: RateStat;
  readonly onTheDraw: RateStat;
}

export const playDrawRates = (samples: readonly GameSample[]): PlayDrawRates => {
  const play = new Tally();
  const draw = new Tally();
  for (const g of samples) (g.onThePlay ? play : draw).add(g.result);
  return { onThePlay: play.stat(), onTheDraw: draw.stat() };
};

/** Hand sizes kept: 7 (no mulligan), 6, 5, 4 or fewer. */
export const MULLIGAN_BUCKETS = ['7', '6', '5', '≤4'] as const;
export type MulliganBucket = (typeof MULLIGAN_BUCKETS)[number];

export interface MulliganCurve {
  /** Games with the hand kept recorded. */
  readonly recorded: number;
  readonly buckets: readonly { readonly hand: MulliganBucket; readonly stat: RateStat }[];
}

export const mulliganCurve = (samples: readonly GameSample[]): MulliganCurve => {
  const tallies = MULLIGAN_BUCKETS.map(() => new Tally());
  let recorded = 0;
  for (const g of samples) {
    if (g.keptSize === null || !Number.isInteger(g.keptSize) || g.keptSize < 0) continue;
    recorded++;
    tallies[Math.min(Math.max(7 - g.keptSize, 0), MULLIGAN_BUCKETS.length - 1)]?.add(g.result);
  }
  return {
    recorded,
    buckets: MULLIGAN_BUCKETS.map((hand, i) => ({ hand, stat: (tallies[i] ?? new Tally()).stat() })),
  };
};

/** Lands in the hand kept: 0–1, 2, 3, 4 or more (ADR-0062). */
export const LAND_BUCKETS = ['0–1', '2', '3', '4+'] as const;
export type LandBucket = (typeof LAND_BUCKETS)[number];

export interface LandCurve {
  /** Games whose kept hand is recorded with every card's land type known. */
  readonly recorded: number;
  readonly buckets: readonly { readonly lands: LandBucket; readonly stat: RateStat }[];
}

export const landCurve = (samples: readonly GameSample[]): LandCurve => {
  const tallies = LAND_BUCKETS.map(() => new Tally());
  let recorded = 0;
  for (const g of samples) {
    if (g.openingLands === null) continue;
    recorded++;
    tallies[Math.min(Math.max(g.openingLands - 1, 0), LAND_BUCKETS.length - 1)]?.add(g.result);
  }
  return {
    recorded,
    buckets: LAND_BUCKETS.map((lands, i) => ({ lands, stat: (tallies[i] ?? new Tally()).stat() })),
  };
};

export interface MatchupRow {
  /** Opponent archetype id; 'unassigned' when the match has none. */
  readonly archetypeId: string;
  /** Finished matches (match results). */
  readonly matches: RateStat;
  /** Games on the play / on the draw against it. */
  readonly onThePlay: RateStat;
  readonly onTheDraw: RateStat;
}

export const UNASSIGNED_ARCHETYPE = 'unassigned';

/**
 * Per opponent archetype: the match win rate (finished matches) and the game win rate on the play
 * and on the draw. The most played first.
 */
export const matchupBreakdown = (deckId: string, matches: readonly Match[]): MatchupRow[] => {
  const rows = new Map<string, { matches: Tally; play: Tally; draw: Tally }>();
  for (const match of matches) {
    if (match.deckId !== deckId) continue;
    const key = match.opponentArchetypeId ?? UNASSIGNED_ARCHETYPE;
    let row = rows.get(key);
    if (!row) {
      row = { matches: new Tally(), play: new Tally(), draw: new Tally() };
      rows.set(key, row);
    }
    if (match.result) row.matches.add(match.result);
    for (const game of match.games) if (game.result) (game.onThePlay ? row.play : row.draw).add(game.result);
  }
  const played = (t: Tally) => t.wins + t.losses + t.draws;
  return [...rows]
    .filter(([, t]) => played(t.matches) > 0 || played(t.play) + played(t.draw) > 0)
    .map(([archetypeId, t]) => ({
      archetypeId,
      matches: t.matches.stat(),
      onThePlay: t.play.stat(),
      onTheDraw: t.draw.stat(),
    }))
    .sort(
      (a, b) =>
        b.matches.n + b.matches.draws - (a.matches.n + a.matches.draws) ||
        a.archetypeId.localeCompare(b.archetypeId),
    );
};
