import type { FormatName } from '../schemas/formats.ts';

export interface ArchetypeEstimate {
  readonly archetypeId: string;
  readonly name: string;
  /** Posterior confidence in [0, 1]; estimates sum to ≤ 1 (the rest is "unknown archetype"). */
  readonly confidence: number;
  readonly matchedCards: readonly string[];
}

export interface EstimateOptions {
  /** Restrict the candidates to one format (unknown or 'other' ⇒ every format). */
  readonly format?: FormatName;
  /**
   * Without a format: restrict the candidates to these formats (the ones card legality still allows,
   * format-detection.ts). Ignored when `format` is set; empty ⇒ every format.
   */
  readonly formats?: readonly FormatName[];
  /**
   * The opponent's commander(s), seen in their command zone (Commander, Brawl). Known for sure: they
   * name the deck, whatever else was played (ADR-0046). Empty or absent = not known.
   */
  readonly commanders?: readonly string[];
}

/**
 * Port for archetype estimation: the local catalogue classifier (`metagame/classifier.ts`) today; a
 * community-data estimator can implement the same contract without touching the UI.
 */
export interface ArchetypeEstimator {
  estimate(seenCards: readonly string[], limit?: number, options?: EstimateOptions): ArchetypeEstimate[];
}
