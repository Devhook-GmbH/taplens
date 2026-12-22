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
 *  2. deck — the deck the game client registered (already linked during the match, ADR-0025);
 *     else the active deck if the player chose one (recording a revision when the cards seen show
 *     1–4 changed copies); otherwise recognised among saved decks, or catalogued as a new detected
 *     deck. The player can correct both from the dashboard;
 *  3. opponent archetype — the one the player set during the match; otherwise the classifier's top
 *     estimate from the opponent's cards (in the match format), so a match whose post-match question
 *     is dismissed, ignored or closed is never left unattributed when an estimate exists. The
 *     player's answer replaces it (ADR-0033). No telemetry comes from it: only an answer sends any.
 */
export const enrichCompletedMatch = (input: Match, deps: EnrichmentDeps): Enriched => {
  let match = input;
  const observed = observedMainDeck(match);
  const ownNames = observed.map((e) => e.name);

  // The client's own deck: the match keeps it, and its format when the client named none.
  const linked = match.deckId
    ? [...deps.decks, ...(deps.activeDeck ? [deps.activeDeck] : [])].find((d) => d.id === match.deckId)
    : undefined;
  // 'other' from the client: a game we have no format for (ADR-0061), never inferred into another.
  const named = match.formatSource === 'protocol';
  if (match.format === 'other' && !named && linked && linked.format !== 'other')
    match = { ...match, format: linked.format, formatSource: 'deck' };

  if (match.format === 'other' && !named) {
    const cards = [...ownNames, ...match.games.flatMap((g) => g.opponentCardsSeen)];
    const detection = detectFormat({
      cards,
      legality: deps.catalogue.legality,
      archetypeFormat: (candidates) => deps.classifier.bestFormat(cards, candidates),
    });
    if (detection.source) match = { ...match, format: detection.format, formatSource: detection.source };
  }

  if (!match.opponentArchetypeId) {
    const opponent = [...new Set(match.games.flatMap((g) => g.opponentCardsSeen))];
    const [top] = deps.classifier.estimate(
      opponent,
      1,
      match.format === 'other' ? {} : { format: match.format },
    );
    if (top) match = { ...match, opponentArchetypeId: top.archetypeId };
  }

  if (match.deckId) return { match };
  const recognitionDeps = { now: deps.now, newId: deps.newId };
  if (deps.activeDeck) {
    const recognition = recognizeDeck(observed, [deps.activeDeck], match.format);
    if (recognition.kind === 'exact' || recognition.kind === 'variant')
      return applyRecognition(match, recognition, observed, { ...recognitionDeps, linkAs: 'manual' });
    return { match: { ...withActiveDeck(match, deps.activeDeck), deckLink: 'manual' } };
  }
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
