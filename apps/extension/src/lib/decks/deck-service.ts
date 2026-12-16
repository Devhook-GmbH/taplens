import {
  type Deck,
  type DecklistProblem,
  DeckSchema,
  type Format,
  FormatSchema,
  type Match,
  parseDecklist,
} from '@taplens/shared';
import * as z from 'zod/mini';

/** Longest pasted decklist read (the import field's limit). */
export const MAX_DECKLIST_TEXT = 20_000;

export interface DeckImportInput {
  readonly name: string;
  readonly format: string;
  readonly text: string;
  /** The deck's own archetype (optional; needed for anonymous sideboard telemetry). */
  readonly archetypeId?: string;
}

export type DeckImportResult =
  | { readonly ok: true; readonly deck: Deck }
  | {
      readonly ok: false;
      readonly reason: 'empty' | 'invalid';
      readonly problems: readonly DecklistProblem[];
    };

/** Parses and validates a pasted decklist into a Deck (pure: clock and id injected). */
export const importDeck = (
  input: DeckImportInput,
  deps: { now: () => Date; newId: () => string },
): DeckImportResult => {
  const parsed = parseDecklist(input.text);
  if (parsed.problems.length > 0) return { ok: false, reason: 'invalid', problems: parsed.problems };
  if (parsed.mainboard.length === 0) return { ok: false, reason: 'empty', problems: [] };
  const at = deps.now().toISOString();
  const candidate = {
    id: deps.newId(),
    name: input.name.trim() || parsed.name || 'Deck',
    format: z.catch(FormatSchema, 'other').parse(input.format),
    ...(input.archetypeId ? { archetypeId: input.archetypeId } : {}),
    mainboard: parsed.mainboard,
    sideboard: parsed.sideboard,
    createdAt: at,
    updatedAt: at,
  };
  const result = DeckSchema.safeParse(candidate);
  return result.success ? { ok: true, deck: result.data } : { ok: false, reason: 'invalid', problems: [] };
};

/**
 * Links a completed match to the deck the player had selected (unless the match already names
 * one), with the revision the player plays now (a synced deck that changed), and takes the deck's
 * format when the game client did not report a known one.
 */
export const withActiveDeck = (match: Match, deck: Deck | undefined): Match => {
  if (!deck || match.deckId) return match;
  const format: Format = match.format === 'other' ? deck.format : match.format;
  return {
    ...match,
    deckId: deck.id,
    ...(deck.currentRevisionId && !match.deckRevisionId ? { deckRevisionId: deck.currentRevisionId } : {}),
    format,
    ...(format === match.format ? {} : { formatSource: 'deck' as const }),
  };
};
