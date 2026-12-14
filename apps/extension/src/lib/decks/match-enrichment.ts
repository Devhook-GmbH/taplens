import {
  applyRecognition,
  type Deck,
  detectFormat,
  type Match,
  type MetagameCatalogue,
  type MetagameClassifier,
  observedMainDeck,
  recognizeDeck,
} from '@taplens/shared';
import { withActiveDeck } from './deck-service';

/** Own-deck archetype is used to name a newly catalogued deck only when this confident. */
const OWN_ARCHETYPE_CONFIDENCE = 0.5;

export interface EnrichmentDeps {
  readonly catalogue: MetagameCatalogue;
  readonly classifier: MetagameClassifier;
  /** The deck the player selected in the popup, if any (wins over recognition). */
  readonly activeDeck: Deck | undefined;
  /** Every saved deck (candidates for recognition). */
  readonly decks: readonly Deck[];
  readonly now: () => Date;
  readonly newId: () => string;
}

export interface Enriched {
  readonly match: Match;
  /** A deck to save: newly catalogued, grown, or with a new revision. */
  readonly deck?: Deck;
}

/**
 * What the background does with a finished match before storing it (ADR-0019), all local:
 *  1. format — kept when the client or the deck size gave it; otherwise inferred from card legality,
 *     with archetype evidence breaking ties;
 *  2. deck — the active deck if the player chose one (recording a revision when the cards seen show
 *     1–4 changed copies); otherwise recognised among saved decks, or catalogued as a new detected
 *     deck. The player can correct both from the dashboard.
 */
export const enrichCompletedMatch = (input: Match, deps: EnrichmentDeps): Enriched => {
  let match = input;
  const observed = observedMainDeck(match);
  const ownNames = observed.map((e) => e.name);

  if (match.format === 'other') {
    const cards = [...ownNames, ...match.games.flatMap((g) => g.opponentCardsSeen)];
    const detection = detectFormat({
      cards,
      legality: deps.catalogue.legality,
      archetypeFormat: (candidates) => deps.classifier.bestFormat(cards, candidates),
    });
    if (detection.source) match = { ...match, format: detection.format, formatSource: detection.source };
  }

  const recognitionDeps = { now: deps.now, newId: deps.newId };
  if (deps.activeDeck) {
    const recognition = recognizeDeck(observed, [deps.activeDeck], match.format);
    if (recognition.kind === 'exact' || recognition.kind === 'variant')
      return applyRecognition(match, recognition, observed, { ...recognitionDeps, linkAs: 'manual' });
    return { match: { ...withActiveDeck(match, deps.activeDeck), deckLink: 'manual' } };
  }
  if (match.deckId) return { match };

  const recognition = recognizeDeck(observed, deps.decks, match.format);
  const [own] =
    recognition.kind === 'unknown'
      ? deps.classifier.estimate(ownNames, 1, match.format === 'other' ? {} : { format: match.format })
      : [];
  return applyRecognition(match, recognition, observed, {
    ...recognitionDeps,
    ...(own && own.confidence >= OWN_ARCHETYPE_CONFIDENCE
      ? { archetype: { id: own.archetypeId, name: own.name } }
      : {}),
  });
};
