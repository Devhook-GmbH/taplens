/**
 * Hypergeometric draw probabilities, computed in log-space for numerical stability.
 * Pure functions: no I/O, fully unit-tested — the overlay calls these every turn.
 */

const logFactorialCache: number[] = [0];

const logFactorial = (n: number): number => {
  for (let i = logFactorialCache.length; i <= n; i++) {
    logFactorialCache[i] = (logFactorialCache[i - 1] ?? 0) + Math.log(i);
  }
  return logFactorialCache[n] ?? 0;
};

const logChoose = (n: number, k: number): number =>
  k < 0 || k > n ? Number.NEGATIVE_INFINITY : logFactorial(n) - logFactorial(k) - logFactorial(n - k);

const assertCounts = (population: number, successes: number, draws: number): void => {
  const valid =
    [population, successes, draws].every((v) => Number.isInteger(v) && v >= 0) &&
    successes <= population &&
    draws <= population;
  if (!valid) {
    throw new RangeError(
      `Invalid hypergeometric parameters: population=${population}, successes=${successes}, draws=${draws}`,
    );
  }
};

/** P(X = k): exactly `k` successes in `draws` draws without replacement. */
export const hypergeometricPmf = (
  population: number,
  successes: number,
  draws: number,
  k: number,
): number => {
  assertCounts(population, successes, draws);
  const logP =
    logChoose(successes, k) + logChoose(population - successes, draws - k) - logChoose(population, draws);
  return Number.isFinite(logP) ? Math.exp(logP) : 0;
};

/** P(X ≥ k): at least `k` successes in `draws` draws. */
export const probabilityAtLeast = (population: number, successes: number, draws: number, k = 1): number => {
  assertCounts(population, successes, draws);
  if (k <= 0) return 1;
  let below = 0;
  for (let i = 0; i < k; i++) below += hypergeometricPmf(population, successes, draws, i);
  return Math.min(1, Math.max(0, 1 - below));
};

export interface DrawOdds {
  readonly card: string;
  readonly copiesLeft: number;
  /** Probability of drawing ≥1 copy on the next draw. */
  readonly nextDraw: number;
  /** Probability of drawing ≥1 copy within `horizon` draws. */
  readonly withinHorizon: number;
}

/**
 * Odds for every card still in the library, sorted by next-draw probability.
 * @param library remaining library as name → copies left
 * @param horizon number of upcoming draws to consider (e.g. 3 turns)
 */
export const libraryDrawOdds = (library: ReadonlyMap<string, number>, horizon = 3): DrawOdds[] => {
  const size = [...library.values()].reduce((sum, n) => sum + n, 0);
  if (size === 0) return [];
  const draws = Math.min(horizon, size);
  return [...library.entries()]
    .filter(([, copies]) => copies > 0)
    .map(([card, copiesLeft]) => ({
      card,
      copiesLeft,
      nextDraw: copiesLeft / size,
      withinHorizon: probabilityAtLeast(size, copiesLeft, draws, 1),
    }))
    .sort((a, b) => b.nextDraw - a.nextDraw || a.card.localeCompare(b.card));
};
