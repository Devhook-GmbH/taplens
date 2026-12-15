import type { EstimateOptions } from '../domain/archetype-estimator.ts';
import type { FormatName } from '../schemas/formats.ts';
import type { MetagameClassifier } from './classifier.ts';
import { detectFormat, type FormatDetection } from './format-detection.ts';

/**
 * Format of the match in progress and the archetypes the overlay may show for it (ADR-0019,
 * ADR-0025). Strict: once the format is established, only that format's archetypes are scored —
 * never another format's (no Modern archetype for a Pauper opponent). Established = the client said
 * it, the player's deck says it, the deck size says it, archetype evidence picked it among the formats
 * card legality allows, or the commons rule picked Pauper. A bare legality guess (the narrowest
 * format) is not established: the candidates are then every format legality still allows.
 * Dependency-free (no Zod): it runs in the in-game bundle.
 */
export interface LiveEvidence {
  /** The format the tracker knows (client label or deck size); 'other' = not known. */
  readonly matchFormat?: FormatName | null;
  /** Format of the deck the player plays (client deck or matched saved deck). */
  readonly deckFormat?: FormatName | null;
  /** Every card seen in the match: the opponent's public cards and the player's own. */
  readonly cards: readonly string[];
}

export interface LiveScope {
  readonly detection: FormatDetection;
  /** True when the format is established (shown as a pill, the only scope of the estimates). */
  readonly established: boolean;
  readonly options: EstimateOptions;
}

export const liveScope = (
  evidence: LiveEvidence,
  legality: Readonly<Record<string, number>>,
  classifier: Pick<MetagameClassifier, 'bestFormat'> | null,
): LiveScope => {
  const known = evidence.matchFormat && evidence.matchFormat !== 'other' ? evidence.matchFormat : null;
  const detection = detectFormat({
    protocolFormat: known,
    deckFormat: evidence.deckFormat ?? null,
    cards: evidence.cards,
    legality,
    ...(classifier
      ? {
          archetypeFormat: (candidates: readonly FormatName[]) =>
            classifier.bestFormat(evidence.cards, candidates),
        }
      : {}),
  });
  const established =
    detection.source !== null &&
    (detection.source !== 'legality' || detection.format === 'pauper' || detection.candidates.length === 1);
  if (established) return { detection, established, options: { format: detection.format } };
  return {
    detection,
    established,
    options: detection.candidates.length > 0 ? { formats: detection.candidates } : {},
  };
};
