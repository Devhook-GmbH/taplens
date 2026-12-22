import {
  CardEntrySchema,
  countsInStats,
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
/**
 * A sideboard choice the player just made between games (ADR-0037), from the overlay: the match it
 * belongs to, the matchup (deck, format, opponent archetype) and the swaps from game 1's main deck.
 */
export const LiveSwapSchema = z.strictObject({
  matchId: z.uuid(),
  deckId: z.uuid(),
  format: FormatSchema,
  opponentArchetypeId: z.string().check(z.minLength(1), z.maxLength(80)),
  game: z.number().check(z.int(), z.gte(2), z.lte(5)),
  in: z.array(CardEntrySchema).check(z.maxLength(30)),
  out: z.array(CardEntrySchema).check(z.maxLength(30)),
});
export type LiveSwap = z.infer<typeof LiveSwapSchema>;
const StoredLiveSwapsSchema = z.array(z.extend(LiveSwapSchema, { at: z.iso.datetime() }));
export type StoredLiveSwap = z.infer<typeof StoredLiveSwapsSchema>[number];
/** Matches in progress remembered at once (the newest win). */
export const MAX_LIVE_SWAPS = 8;

export interface LiveSwapStorage {
  getValue(): Promise<unknown>;
  setValue(value: StoredLiveSwap[]): Promise<void>;
}

const readLive = async (storage: LiveSwapStorage): Promise<StoredLiveSwap[]> => {
  const parsed = StoredLiveSwapsSchema.safeParse(await storage.getValue().catch(() => null));
  return parsed.success ? parsed.data : [];
};

/**
 * Remembers the player's sideboarding the moment they confirm it, before the match is over: the
 * dashboard's plans and the PDF show it at once. Kept for the browser session only (session
 * storage, on this device), one entry per match, replaced by the saved match (`forgetLiveSwap`).
 * A choice that keeps game 1's deck, an unknown format or an invalid entry is ignored.
 */
export const recordLiveSwap = async (
  raw: unknown,
  deps: { storage: LiveSwapStorage; now: () => Date },
): Promise<boolean> => {
  const parsed = LiveSwapSchema.safeParse(raw);
  if (!parsed.success || parsed.data.format === 'other') return false;
  if (parsed.data.in.length + parsed.data.out.length === 0) return false;
  const entry = { ...parsed.data, at: deps.now().toISOString() };
  const kept = (await readLive(deps.storage)).filter((e) => e.matchId !== entry.matchId);
  await deps.storage.setValue([entry, ...kept].slice(0, MAX_LIVE_SWAPS));
  return true;
};

/** The match is saved with its sideboarding: its live entry has nothing left to add. */
export const forgetLiveSwap = async (matchId: string, storage: LiveSwapStorage): Promise<void> => {
  const kept = await readLive(storage);
  if (kept.some((e) => e.matchId === matchId))
    await storage.setValue(kept.filter((e) => e.matchId !== matchId));
};

/** A deck name was deleted (ADR-0055): its live entries would name an archetype that is gone. */
export const forgetLiveSwapsOf = async (archetypeId: string, storage: LiveSwapStorage): Promise<void> => {
  const kept = await readLive(storage);
  if (kept.some((e) => e.opponentArchetypeId === archetypeId))
    await storage.setValue(kept.filter((e) => e.opponentArchetypeId !== archetypeId));
};

/** A live entry as the match in progress it stands for (until that match is saved under its id). */
export const liveSwapMatch = (entry: StoredLiveSwap): Match => ({
  id: entry.matchId,
  startedAt: entry.at,
  format: entry.format,
  deckId: entry.deckId,
  opponentArchetypeId: entry.opponentArchetypeId,
  games: [
    { number: 1, onThePlay: false, opponentCardsSeen: [] },
    {
      number: entry.game,
      onThePlay: false,
      opponentCardsSeen: [],
      sideboardPlan: { in: entry.in, out: entry.out },
    },
  ],
});

/** Saved matches, plus the matches in progress whose sideboarding is only live so far. */
const withLive = async (matches: Match[], storage: LiveSwapStorage | undefined): Promise<Match[]> => {
  if (!storage) return matches;
  const saved = new Set(matches.map((m) => m.id));
  return [...matches, ...(await readLive(storage)).filter((e) => !saved.has(e.matchId)).map(liveSwapMatch)];
};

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
 * are left out. A sideboarding confirmed in a match still in progress counts at once (ADR-0037).
 */
export const listDeckMatchups = async (
  raw: unknown,
  deps: {
    decks: Pick<DeckRepository, 'list'>;
    guides: Pick<DexieGuideRepository, 'listForDeck'>;
    matches: Pick<MatchRepository, 'list'>;
    classifier: MetagameClassifier;
    formatOf: (archetypeId: string) => Format | undefined;
    /** Sideboarding of matches in progress (`recordLiveSwap`). */
    live?: LiveSwapStorage;
  },
): Promise<DeckMatchups> => {
  const parsed = z.string().check(z.minLength(1), z.maxLength(64)).safeParse(raw);
  if (!parsed.success) return { faced: [], plans: [] };
  const decks = await deps.decks.list();
  const deck = decks.find((d) => d.id === parsed.data);
  if (!deck) return { faced: [], plans: [] };
  const deckIds = sameDeckIds(decks, deck.id);
  const guides = (await Promise.all([...deckIds].map((id) => deps.guides.listForDeck(id)))).flat();
  const played = (await deps.matches.list()).filter(countsInStats); // never a practice match (ADR-0060)
  return deckMatchups(await withLive(played, deps.live), guides, {
    deckIds,
    deckIdOrder: [...deckIds],
    deck: { mainboard: currentList(deck), sideboard: deck.sideboard },
    format: deck.format,
    archetypeOf: pastArchetype(deps.classifier),
    formatOf: deps.formatOf,
  });
};
