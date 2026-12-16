import {
  CardEntrySchema,
  currentList,
  type Deck,
  type DeckBadge,
  detectFormat,
  type Format,
  FormatSchema,
  type LearnedPlan,
  learnSideboardPlan,
  type Match,
  type MetagameCatalogue,
  type MetagameClassifier,
  recognizeDeck,
  reconcileClientDeck,
  revisionList,
  type SideboardGuide,
  sameDeckIds,
} from '@taplens/shared';
import * as z from 'zod/mini';
import type { DeckRepository } from '../db/deck-repository';
import type { DexieGuideRepository } from '../db/guide-repository';
import type { MatchRepository } from '../db/match-repository';
import type { ResolvedDeck } from '../tracking/endstep-tracking';

/**
 * Background side of the client's own deck (ADR-0025). Content-script messages are a trust
 * boundary: every input is validated again here. All local: nothing leaves the device.
 */

/** A deck name from the player's own archetype only when this confident. */
const OWN_ARCHETYPE_CONFIDENCE = 0.5;
/** A past match's opponent archetype, when not confirmed, only from an estimate this confident. */
const PAST_ARCHETYPE_CONFIDENCE = 0.5;

const CaptureSchema = z.strictObject({
  format: FormatSchema,
  mainboard: z.array(CardEntrySchema).check(z.minLength(1), z.maxLength(250)),
  sideboard: z.array(CardEntrySchema).check(z.maxLength(250)),
});
const LiveSchema = z.strictObject({
  format: FormatSchema,
  cards: z.array(CardEntrySchema).check(z.minLength(1), z.maxLength(250)),
});
const SuggestSchema = z.strictObject({
  deckId: z.nullable(z.string().check(z.maxLength(64))),
  opponentArchetypeId: z.string().check(z.minLength(1), z.maxLength(80)),
});

export interface MetagameDeps {
  readonly catalogue: MetagameCatalogue;
  readonly classifier: MetagameClassifier;
}

const resolved = (
  deck: Deck,
  badge: DeckBadge,
  link: ResolvedDeck['link'],
  revisionId: string | undefined,
): ResolvedDeck => ({
  deckId: deck.id,
  name: deck.name,
  format: deck.format,
  badge,
  link,
  ...(revisionId === undefined ? {} : { revisionId }),
  mainboard: currentList(deck),
});

/**
 * The complete main deck the client showed: its format (the client's, else detected from the deck's
 * own cards), reconciled with the saved decks, saved when it changed.
 */
export const captureClientDeck = async (
  raw: unknown,
  deps: MetagameDeps & { decks: Pick<DeckRepository, 'list' | 'save'>; now: () => Date; newId: () => string },
): Promise<{ result: ResolvedDeck | null; savedId?: string }> => {
  const parsed = CaptureSchema.safeParse(raw);
  if (!parsed.success) return { result: null };
  const { mainboard, sideboard } = parsed.data;
  const names = mainboard.map((e) => e.name);
  let format = parsed.data.format;
  if (format === 'other') {
    const detection = detectFormat({
      deckSize: mainboard.reduce((n, e) => n + e.count, 0),
      cards: names,
      legality: deps.catalogue.legality,
      archetypeFormat: (candidates) => deps.classifier.bestFormat(names, candidates),
    });
    if (detection.source) format = detection.format;
  }
  const [own] = deps.classifier.estimate(names, 1, format === 'other' ? {} : { format });
  const resolution = reconcileClientDeck(
    await deps.decks.list(),
    { format, mainboard, sideboard: sideboard.slice(0, 30) },
    {
      now: deps.now,
      newId: deps.newId,
      ...(own && own.confidence >= OWN_ARCHETYPE_CONFIDENCE ? { name: own.name } : {}),
    },
  );
  if (resolution.save) await deps.decks.save(resolution.deck);
  return {
    result: resolved(resolution.deck, resolution.badge, resolution.link, resolution.revisionId),
    ...(resolution.save ? { savedId: resolution.deck.id } : {}),
  };
};

/**
 * The saved deck the player's own cards seen so far match (no list from the client nor the popup):
 * an exact list or a known revision, or a close variant (its list is then not exact: no odds).
 * Nothing is saved; detected (partial) decks are not candidates.
 */
export const recognizeLive = async (
  raw: unknown,
  deps: { decks: Pick<DeckRepository, 'list'> },
): Promise<ResolvedDeck | null> => {
  const parsed = LiveSchema.safeParse(raw);
  if (!parsed.success) return null;
  const decks = (await deps.decks.list()).filter((d) => d.origin !== 'detected');
  const recognition = recognizeDeck(parsed.data.cards, decks, parsed.data.format);
  if (recognition.kind === 'exact') {
    const { deck, revisionId } = recognition;
    const revision = deck.revisions?.find((r) => r.id === revisionId);
    if (!revision)
      return resolved(
        deck,
        deck.origin === 'synced' ? { kind: 'synced' } : { kind: 'exact' },
        'exact',
        undefined,
      );
    const badge: DeckBadge = {
      kind: 'revision',
      added: revision.added.reduce((n, e) => n + e.count, 0),
      removed: revision.removed.reduce((n, e) => n + e.count, 0),
    };
    return { ...resolved(deck, badge, 'exact', revision.id), mainboard: revisionList(deck, revision) };
  }
  if (recognition.kind === 'variant')
    return resolved(
      recognition.deck,
      { kind: 'revision', added: recognition.added.reduce((n, e) => n + e.count, 0), removed: 0 },
      'variant',
      undefined,
    );
  return null;
};

export interface SideboardSuggestion {
  /** The player's own guide for the matchup (Step 4), if they wrote one. */
  readonly guide: SideboardGuide | null;
  /** Their usual swaps in the matchup, learnt from their recorded matches. */
  readonly learned: LearnedPlan | null;
}

/**
 * Between games: the player's guide for (deck, opponent archetype), and their sideboard memory for
 * the strict matchup (deck, format, opponent archetype), ADR-0030. "This deck" is the deck and its
 * saved copies with the same fingerprint, never other decks of its archetype. The format is the
 * archetype's own (catalogue), else the deck's. A past match counts under the archetype the player
 * set, else a confident estimate from its public opponent cards.
 */
export const suggestSideboard = async (
  raw: unknown,
  deps: {
    decks: Pick<DeckRepository, 'list'>;
    guides: Pick<DexieGuideRepository, 'find'>;
    matches: Pick<MatchRepository, 'list'>;
    classifier: MetagameClassifier;
    /** The format of an opponent archetype id (catalogue in use), or undefined if unknown. */
    formatOf: (archetypeId: string) => Format | undefined;
    activeDeckId: () => Promise<string>;
  },
): Promise<SideboardSuggestion> => {
  const parsed = SuggestSchema.safeParse(raw);
  if (!parsed.success) return { guide: null, learned: null };
  const deckId = parsed.data.deckId || (await deps.activeDeckId().catch(() => ''));
  if (!deckId) return { guide: null, learned: null };
  const { opponentArchetypeId } = parsed.data;
  const decks = await deps.decks.list();
  const format = deps.formatOf(opponentArchetypeId) ?? decks.find((d) => d.id === deckId)?.format ?? 'other';
  const archetypeOf = (m: Match) => {
    if (m.opponentArchetypeId) return m.opponentArchetypeId;
    const cards = [...new Set(m.games.flatMap((g) => g.opponentCardsSeen))];
    const [top] = deps.classifier.estimate(cards, 1, m.format === 'other' ? {} : { format: m.format });
    return top && top.confidence >= PAST_ARCHETYPE_CONFIDENCE ? top.archetypeId : undefined;
  };
  const guide = (await deps.guides.find(deckId, opponentArchetypeId)) ?? null;
  const learned = learnSideboardPlan(await deps.matches.list(), {
    deckIds: sameDeckIds(decks, deckId),
    format,
    archetypeId: opponentArchetypeId,
    archetypeOf,
  });
  return { guide, learned };
};
