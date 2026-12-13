import type { Archetype } from '../schemas/archetype.ts';

export interface ArchetypeEstimate {
  readonly archetypeId: string;
  readonly name: string;
  /** Normalised confidence in [0, 1]; estimates sum to ≤ 1. */
  readonly confidence: number;
  readonly matchedCards: readonly string[];
}

/**
 * Strategy interface: the local signature matcher ships in the Free plan; a community-data
 * estimator (community data / backend) can implement the same contract without touching the UI.
 */
export interface ArchetypeEstimator {
  estimate(seenCards: readonly string[], limit?: number): ArchetypeEstimate[];
}

const normalize = (name: string): string => name.trim().toLocaleLowerCase('en');

/**
 * Weighted signature matching. Score = Σ weights of signature cards seen, normalised so that
 * confidences sum to 1 across candidates (with an "unknown" mass that shrinks as evidence grows).
 */
export class SignatureArchetypeEstimator implements ArchetypeEstimator {
  private readonly index: ReadonlyArray<{ archetype: Archetype; weights: ReadonlyMap<string, number> }>;

  constructor(
    archetypes: readonly Archetype[],
    /** Prior mass reserved for "unknown archetype"; higher = more conservative. */
    private readonly unknownPrior = 1,
  ) {
    this.index = archetypes.map((archetype) => ({
      archetype,
      weights: new Map(archetype.signature.map((c) => [normalize(c.name), c.weight])),
    }));
  }

  estimate(seenCards: readonly string[], limit = 3): ArchetypeEstimate[] {
    const seen = [...new Set(seenCards.map(normalize))];
    if (seen.length === 0) return [];

    const scored = this.index
      .map(({ archetype, weights }) => {
        const matched = seen.filter((card) => weights.has(card));
        const score = matched.reduce((sum, card) => sum + (weights.get(card) ?? 0), 0);
        return { archetype, matched, score };
      })
      .filter((s) => s.score > 0);

    const mass = scored.reduce((sum, s) => sum + s.score, 0) + this.unknownPrior;

    return scored
      .map(({ archetype, matched, score }) => ({
        archetypeId: archetype.id,
        name: archetype.name,
        confidence: score / mass,
        matchedCards: matched,
      }))
      .sort((a, b) => b.confidence - a.confidence || a.name.localeCompare(b.name))
      .slice(0, limit);
  }
}
