import {
  CardEntrySchema,
  currentList,
  type Deck,
  type DeckBadge,
  type DeckMatchups,
  deckMatchups,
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
import { API_CONTRACT } from '@taplens/shared/endstep';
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
  externalId: z.optional(z.string().check(z.regex(API_CONTRACT.deckId))),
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
 * own cards), reconciled with the saved decks, saved when it changed. With the client's id of the
 * deck selected to play, that deck decides (ADR-0030); its superseded local deck is saved too.
 */
export const captureClientDeck = async (
  raw: unknown,
  deps: MetagameDeps & { decks: Pick<DeckRepository, 'list' | 'save'>; now: () => Date; newId: () => string },
): Promise<{ result: ResolvedDeck | null; savedId?: string; supersededId?: string }> => {
  const parsed = CaptureSchema.safeParse(raw);
  if (!parsed.success) return { result: null };
  const { mainboard, sideboard, externalId } = parsed.data;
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
    { format, mainboard, sideboard: sideboard.slice(0, 30), ...(externalId ? { externalId } : {}) },
    {
      now: deps.now,
      newId: deps.newId,
      ...(own && own.confidence >= OWN_ARCHETYPE_CONFIDENCE ? { name: own.name } : {}),
    },
  );
  if (resolution.superseded) await deps.decks.save(resolution.superseded);
  if (resolution.save) await deps.decks.save(resolution.deck);
  return {
    result: resolved(resolution.deck, resolution.badge, resolution.link, resolution.revisionId),
    ...(resolution.save ? { savedId: resolution.deck.id } : {}),
    ...(resolution.superseded ? { supersededId: resolution.superseded.id } : {}),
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

/** A past match's opponent archetype: the one the player set, else a confident estimate. */
const pastArchetype =
  (classifier: MetagameClassifier) =>
  (m: Match): string | undefined => {
    if (m.opponentArchetypeId) return m.opponentArchetypeId;
    const cards = [...new Set(m.games.flatMap((g) => g.opponentCardsSeen))];
    const [top] = classifier.estimate(cards, 1, m.format === 'other' ? {} : { format: m.format });
    return top && top.confidence >= PAST_ARCHETYPE_CONFIDENCE ? top.archetypeId : undefined;
  };

export interface SideboardSuggestion {
  /** The player's own guide for the matchup (Step 4), if they wrote one. */
  readonly guide: SideboardGuide | null;
  /** Their usual swaps in the matchup, learnt from their recorded matches. */
  readonly learned: LearnedPlan | null;
}

/**
 * Between games: the player's guide for (deck, opponent archetype), and their sideboard memory for
 * the strict matchup (deck, format, opponent archetype), ADR-0030. "This deck" is the same deck on
 * the game client however much it was edited (for a deck the client never named: its saved copies
 * with the same cards), never other decks of its archetype; the guide is the deck's own, else the
 * newest of the same deck. The format is the archetype's own (catalogue), else the deck's. A past
 * match counts under the archetype the player set, else a confident estimate from its public
 * opponent cards. The memory fits the deck's lists now (a card edited out is not suggested).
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
  const archetypeOf = pastArchetype(deps.classifier);
  const deckIds = sameDeckIds(decks, deckId);
  let guide: SideboardGuide | null = null;
  for (const id of deckIds) {
    guide = (await deps.guides.find(id, opponentArchetypeId)) ?? null;
    if (guide) break;
  }
  const deck = decks.find((d) => d.id === deckId);
  const learned = learnSideboardPlan(await deps.matches.list(), {
    deckIds,
    ...(deck ? { deck: { mainboard: currentList(deck), sideboard: deck.sideboard } } : {}),
    format,
    archetypeId: opponentArchetypeId,
    archetypeOf,
  });
  return { guide, learned };
};

/**
 * The dashboard's view of one deck's sideboard plans (ADR-0036): for every matchup in the deck's
 * format, the player's saved guide and their latest recorded swaps (the same memory the overlay
 * shows between games), plus the archetypes faced with it. Guides for archetypes of other formats
 * are left out.
 */
export const listDeckMatchups = async (
  raw: unknown,
  deps: {
    decks: Pick<DeckRepository, 'list'>;
    guides: Pick<DexieGuideRepository, 'listForDeck'>;
    matches: Pick<MatchRepository, 'list'>;
    classifier: MetagameClassifier;
    formatOf: (archetypeId: string) => Format | undefined;
  },
): Promise<DeckMatchups> => {
  const parsed = z.string().check(z.minLength(1), z.maxLength(64)).safeParse(raw);
  if (!parsed.success) return { faced: [], plans: [] };
  const decks = await deps.decks.list();
  const deck = decks.find((d) => d.id === parsed.data);
  if (!deck) return { faced: [], plans: [] };
  const deckIds = sameDeckIds(decks, deck.id);
  const guides = (await Promise.all([...deckIds].map((id) => deps.guides.listForDeck(id)))).flat();
  return deckMatchups(await deps.matches.list(), guides, {
    deckIds,
    deckIdOrder: [...deckIds],
    deck: { mainboard: currentList(deck), sideboard: deck.sideboard },
    format: deck.format,
    archetypeOf: pastArchetype(deps.classifier),
    formatOf: deps.formatOf,
  });
};
