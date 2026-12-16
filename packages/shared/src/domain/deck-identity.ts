import type { Deck } from '../schemas/deck.ts';
import { savedDeckFingerprint } from './deck-fingerprint.ts';

/**
 * Which local decks are "this deck" for matchup memory (ADR-0030). The player's deck on the game
 * client is a persistent object with its own id: editing it there, even swapping many cards, keeps
 * it the same deck, and only a different deck on the client starts a separate history.
 *
 *  - A deck linked to the client (`external`) is that client deck: every local deck ever linked to
 *    the same client id (its revisions live inside it; a change too large for one continues in a
 *    new local deck that keeps the link, `supersededBy`). Never another client deck, even one with
 *    the very same cards.
 *  - A deck the client never named (imported, detected) has no persistent id: it is itself and its
 *    duplicate imports, the unlinked decks with the same fingerprint.
 */
export const deckIdentity = (deck: Deck): string =>
  deck.external ? `${deck.external.source}:${deck.external.id}` : `cards:${savedDeckFingerprint(deck)}`;

/** The ids that share `deckId`'s identity, `deckId` first. Unknown id ⇒ just that id. */
export const sameDeckIds = (decks: readonly Deck[], deckId: string): ReadonlySet<string> => {
  const deck = decks.find((d) => d.id === deckId);
  if (!deck) return new Set([deckId]);
  const identity = deckIdentity(deck);
  return new Set([deckId, ...decks.filter((d) => deckIdentity(d) === identity).map((d) => d.id)]);
};
