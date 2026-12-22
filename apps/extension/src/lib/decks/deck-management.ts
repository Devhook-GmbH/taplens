import { DeckIdSchema, FormatSchema, type Match, type SideboardGuide } from '@taplens/shared';
import * as z from 'zod/mini';
import type { DeckRepository } from '../db/deck-repository';
import type { MatchRepository } from '../db/match-repository';

/** Most matches one bulk assignment touches (a whole history of unassigned matches fits). */
export const MAX_ASSIGN = 5000;

export interface DeckManagementDeps {
  readonly matches: Pick<MatchRepository, 'get' | 'list' | 'save'>;
  readonly decks: Pick<DeckRepository, 'get' | 'save' | 'remove'>;
  readonly guides: {
    listForDeck(deckId: string): Promise<SideboardGuide[]>;
    find(deckId: string, opponentArchetypeId: string): Promise<SideboardGuide | undefined>;
    save(guide: SideboardGuide): Promise<SideboardGuide>;
    removeForDeck(deckId: string): Promise<void>;
  };
  readonly now: () => Date;
}

const SetFormatSchema = z.strictObject({ id: DeckIdSchema, format: FormatSchema });
const MergeSchema = z.strictObject({ from: DeckIdSchema, into: DeckIdSchema });
const AssignSchema = z.strictObject({
  ids: z.array(z.uuid()).check(z.minLength(1), z.maxLength(MAX_ASSIGN)),
  deckId: DeckIdSchema,
});

/** The player files a deck under another format (ADR-0062): the deck only, its matches keep theirs. */
export const setDeckFormat = async (raw: unknown, deps: DeckManagementDeps): Promise<string | null> => {
  const input = SetFormatSchema.safeParse(raw);
  if (!input.success) return null;
  const deck = await deps.decks.get(input.data.id);
  if (!deck || deck.format === input.data.format) return null;
  await deps.decks.save({ ...deck, format: input.data.format, updatedAt: deps.now().toISOString() });
  return deck.id;
};

/** A match moved to another deck by the player: that deck's, as saved (no revision of the old one). */
const movedTo = (match: Match, deckId: string): Match => {
  const { deckRevisionId: _revision, ...rest } = match;
  return { ...rest, deckId, deckLink: 'user' };
};

/**
 * One deck split under two names becomes one (ADR-0062): every match of `from` moves to `into`, and
 * so does each of its sideboard guides for a matchup `into` has no guide for (`into`'s own wins);
 * then `from` is deleted, as "Delete" does. Its revisions go with it: its matches count under
 * `into`'s saved list. null when either deck is unknown or both are the same.
 */
export const mergeDecks = async (
  raw: unknown,
  deps: DeckManagementDeps,
): Promise<{ matches: string[]; guides: string[]; removed: string } | null> => {
  const input = MergeSchema.safeParse(raw);
  if (!input.success || input.data.from === input.data.into) return null;
  const { from, into } = input.data;
  if (!(await deps.decks.get(from)) || !(await deps.decks.get(into))) return null;
  const moved: string[] = [];
  for (const match of await deps.matches.list()) {
    if (match.deckId !== from) continue;
    await deps.matches.save(movedTo(match, into));
    moved.push(match.id);
  }
  const guides: string[] = [];
  for (const guide of await deps.guides.listForDeck(from)) {
    if (!(await deps.guides.find(into, guide.opponentArchetypeId))) {
      const saved = await deps.guides.save({ ...guide, deckId: into });
      guides.push(saved.id);
    } else guides.push(guide.id); // dropped with `from`
  }
  await deps.guides.removeForDeck(from);
  await deps.decks.remove(from);
  return { matches: moved, guides, removed: from };
};

/** Matches the client gave no deck for, filed under one in one go (ADR-0062): only those without one. */
export const assignDeck = async (raw: unknown, deps: DeckManagementDeps): Promise<string[]> => {
  const input = AssignSchema.safeParse(raw);
  if (!input.success || !(await deps.decks.get(input.data.deckId))) return [];
  const assigned: string[] = [];
  for (const id of new Set(input.data.ids)) {
    const match = await deps.matches.get(id);
    if (!match || match.deckId) continue;
    await deps.matches.save(movedTo(match, input.data.deckId));
    assigned.push(id);
  }
  return assigned;
};
