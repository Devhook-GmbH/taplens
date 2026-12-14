import { cardKey, isBasicLand } from '../metagame/card-key.ts';
import type { CardEntry, Format } from '../schemas/card.ts';
import { type Deck, type DeckRevision, MAX_DECK_REVISIONS } from '../schemas/deck.ts';
import type { DeckLink, Match } from '../schemas/match.ts';

/**
 * Own-deck recognition (ADR-0019). Input: the player's own cards seen in game 1 of a match (before
 * any sideboarding), as most-copies-at-once per name; a partial sample of the main deck. Output: the
 * saved deck they were playing, a new revision of it, or a newly catalogued deck.
 *
 * Similarity is a weighted card overlap. Each card weighs ln(1 + N/df) over the N candidate decks
 * (a card in every deck says little; a card in none says "not these decks" loudly); basic lands are
 * ignored. For a deck list D and observed copies O:
 *   matched  = Σ min(O_c, D_c)              copies the list explains
 *   added    = Σ max(0, O_c − D_c)          copies the list cannot explain
 *   precision = Σ w·min(O,D) / Σ w·O        share of the weighted evidence explained
 * Decisions (imported decks are complete lists; detected decks are partial and grow):
 *   exact    added = 0 against the deck or one of its revisions
 *   variant  1 ≤ added ≤ 4 against the saved deck, precision ≥ 0.6  ⇒ record the card diff
 *   grow     detected deck, ≥ 40 % of the copies seen already in it   ⇒ merge the new cards into it
 *            (unweighted: a partial list is expected to miss cards)
 *   unknown  anything else, with enough evidence                       ⇒ catalogue a new detected deck
 * Fewer than MIN_EVIDENCE non-basic copies seen ⇒ insufficient: nothing is linked or created.
 * Pure and deterministic; ties go to the most recently updated deck, then the id.
 */
export const MIN_EVIDENCE = 5;
export const MAX_VARIANT_CHANGES = 4;
const VARIANT_PRECISION = 0.6;
const GROW_SHARE = 0.4;

export type DeckRecognition =
  | { readonly kind: 'insufficient' }
  | {
      readonly kind: 'exact';
      readonly deck: Deck;
      readonly revisionId?: string;
      /** Detected deck only: newly seen copies to merge into its (partial) list. */
      readonly grow?: readonly CardEntry[];
    }
  | { readonly kind: 'variant'; readonly deck: Deck; readonly added: readonly CardEntry[] }
  | { readonly kind: 'unknown' };

type Counts = ReadonlyMap<string, { readonly name: string; readonly count: number }>;

const toCounts = (entries: readonly CardEntry[]): Map<string, { name: string; count: number }> => {
  const counts = new Map<string, { name: string; count: number }>();
  for (const { name, count } of entries) {
    if (isBasicLand(name)) continue;
    const key = cardKey(name);
    const current = counts.get(key);
    counts.set(key, { name: current?.name ?? name, count: (current?.count ?? 0) + count });
  }
  return counts;
};

/** The main deck as it is with a revision applied (base + added − removed). */
export const revisionList = (deck: Deck, revision?: DeckRevision): CardEntry[] => {
  const counts = new Map<string, { name: string; count: number }>();
  const add = (entries: readonly CardEntry[], sign: 1 | -1) => {
    for (const { name, count } of entries) {
      const key = cardKey(name);
      const current = counts.get(key);
      counts.set(key, { name: current?.name ?? name, count: (current?.count ?? 0) + sign * count });
    }
  };
  add(deck.mainboard, 1);
  if (revision) {
    add(revision.added, 1);
    add(revision.removed, -1);
  }
  return [...counts.values()].filter((e) => e.count > 0);
};

/** The main deck the player plays now: the saved list with its current revision applied, if any. */
export const currentList = (deck: Deck): CardEntry[] =>
  revisionList(
    deck,
    deck.currentRevisionId === undefined
      ? undefined
      : deck.revisions?.find((r) => r.id === deck.currentRevisionId),
  );

interface Fit {
  readonly matched: number;
  readonly added: CardEntry[];
  readonly addedCopies: number;
  readonly precision: number;
  readonly coverage: number;
  /** Unweighted share of the observed copies the list explains. */
  readonly share: number;
}

const measureFit = (observed: Counts, list: Counts, weight: (key: string) => number): Fit => {
  let matched = 0;
  let explained = 0;
  let evidence = 0;
  let addedCopies = 0;
  const added: CardEntry[] = [];
  for (const [key, { name, count }] of observed) {
    const have = list.get(key)?.count ?? 0;
    const w = weight(key);
    matched += Math.min(count, have);
    explained += w * Math.min(count, have);
    evidence += w * count;
    if (count > have) {
      added.push({ name, count: count - have });
      addedCopies += count - have;
    }
  }
  const listSize = [...list.values()].reduce((t, e) => t + e.count, 0);
  return {
    matched,
    added: added.sort((a, b) => a.name.localeCompare(b.name)),
    addedCopies,
    precision: evidence === 0 ? 0 : explained / evidence,
    coverage: listSize === 0 ? 0 : matched / listSize,
    share: matched + addedCopies === 0 ? 0 : matched / (matched + addedCopies),
  };
};

const compatible = (deck: Deck, format: Format | undefined) =>
  format === undefined || format === 'other' || deck.format === 'other' || deck.format === format;

const sameEntries = (a: readonly CardEntry[], b: readonly CardEntry[]) => {
  const key = (list: readonly CardEntry[]) =>
    list
      .map((e) => `${cardKey(e.name)}×${e.count}`)
      .sort()
      .join('|');
  return key(a) === key(b);
};

export const recognizeDeck = (
  observedCards: readonly CardEntry[],
  decks: readonly Deck[],
  format?: Format,
): DeckRecognition => {
  const observed = toCounts(observedCards);
  const evidence = [...observed.values()].reduce((t, e) => t + e.count, 0);
  if (evidence < MIN_EVIDENCE) return { kind: 'insufficient' };

  const candidates = decks.filter((d) => compatible(d, format));
  const lists = candidates.map((deck) => ({ deck, base: toCounts(deck.mainboard) }));
  const df = new Map<string, number>();
  for (const { base } of lists) for (const key of base.keys()) df.set(key, (df.get(key) ?? 0) + 1);
  const n = Math.max(lists.length, 1);
  const weight = (key: string) => Math.log(1 + n / Math.max(df.get(key) ?? 0, 0.5));

  type Scored = { deck: Deck; revisionId?: string; fit: Fit; baseFit: Fit };
  const scored: Scored[] = lists.flatMap(({ deck, base }) => {
    const baseFit = measureFit(observed, base, weight);
    return [
      { deck, fit: baseFit, baseFit },
      ...(deck.revisions ?? []).map((r) => ({
        deck,
        revisionId: r.id,
        fit: measureFit(observed, toCounts(revisionList(deck, r)), weight),
        baseFit,
      })),
    ];
  });
  // On a full tie, the list the player plays now wins: the saved list, or the current revision of
  // a synced deck that changed on the game client.
  const current = (s: Scored) => (s.revisionId === s.deck.currentRevisionId ? -1 : 0);
  const rank = (a: Scored, b: Scored) =>
    b.fit.precision - a.fit.precision ||
    a.fit.addedCopies - b.fit.addedCopies ||
    b.fit.coverage - a.fit.coverage ||
    current(a) - current(b) ||
    b.deck.updatedAt.localeCompare(a.deck.updatedAt) ||
    a.deck.id.localeCompare(b.deck.id);
  scored.sort(rank);

  const exact = scored.find((s) => s.fit.addedCopies === 0 && s.fit.matched >= MIN_EVIDENCE);
  if (exact)
    return {
      kind: 'exact',
      deck: exact.deck,
      ...(exact.revisionId === undefined ? {} : { revisionId: exact.revisionId }),
    };

  const variant = scored.find(
    (s) =>
      s.deck.origin !== 'detected' &&
      s.revisionId === undefined &&
      s.baseFit.addedCopies <= MAX_VARIANT_CHANGES &&
      s.baseFit.matched >= MIN_EVIDENCE &&
      s.baseFit.precision >= VARIANT_PRECISION,
  );
  if (variant) {
    const known = (variant.deck.revisions ?? []).find(
      (r) => r.removed.length === 0 && sameEntries(r.added, variant.baseFit.added),
    );
    return known
      ? { kind: 'exact', deck: variant.deck, revisionId: known.id }
      : { kind: 'variant', deck: variant.deck, added: variant.baseFit.added };
  }

  const grow = scored.find(
    (s) =>
      s.deck.origin === 'detected' &&
      s.revisionId === undefined &&
      s.fit.matched >= MIN_EVIDENCE &&
      s.fit.share >= GROW_SHARE,
  );
  if (grow) return { kind: 'exact', deck: grow.deck, grow: grow.fit.added };
  return { kind: 'unknown' };
};

/** Copies merged by name (most copies wins): a detected deck's list grows with what play reveals. */
export const mergeObserved = (list: readonly CardEntry[], seen: readonly CardEntry[]): CardEntry[] => {
  const merged = new Map(list.map((e) => [cardKey(e.name), { ...e }]));
  for (const e of seen) {
    const current = merged.get(cardKey(e.name));
    if (!current) merged.set(cardKey(e.name), { ...e });
    else current.count = Math.max(current.count, e.count);
  }
  return [...merged.values()].map((e) => ({ name: e.name, count: Math.min(e.count, 250) })).slice(0, 250);
};

/** Name of a newly catalogued deck: the archetype if known, else its two most-seen cards. */
export const detectedDeckName = (observed: readonly CardEntry[], archetypeName?: string): string => {
  if (archetypeName) return archetypeName.slice(0, 120);
  const top = [...observed]
    .filter((e) => !isBasicLand(e.name))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 2)
    .map((e) => e.name);
  return (top.join(' / ') || 'Deck').slice(0, 120);
};

export interface RecognitionOutcome {
  readonly match: Match;
  /** The deck to save (new, grown, or with a new revision), if any changed. */
  readonly deck?: Deck;
}

/**
 * Applies a recognition to a finished match: links deck and revision, records a new revision,
 * grows a detected deck, or catalogues a new one. `linkAs` overrides the link kind (the active deck).
 */
export const applyRecognition = (
  match: Match,
  recognition: DeckRecognition,
  observed: readonly CardEntry[],
  deps: {
    readonly now: () => Date;
    readonly newId: () => string;
    readonly archetype?: { readonly id: string; readonly name: string };
    readonly linkAs?: DeckLink;
  },
): RecognitionOutcome => {
  const at = deps.now().toISOString();
  const link = (deck: Deck, kind: DeckLink, revisionId?: string): Match => {
    const { deckRevisionId: _old, ...rest } = match;
    return {
      ...rest,
      deckId: deck.id,
      deckLink: deps.linkAs ?? kind,
      ...(revisionId === undefined ? {} : { deckRevisionId: revisionId }),
      ...(match.format === 'other' && deck.format !== 'other'
        ? { format: deck.format, formatSource: 'deck' }
        : {}),
    };
  };
  switch (recognition.kind) {
    case 'insufficient':
      return { match };
    case 'exact': {
      const { deck, grow } = recognition;
      if (grow && grow.length > 0) {
        const grown = { ...deck, mainboard: mergeObserved(deck.mainboard, grow), updatedAt: at };
        return { match: link(grown, 'exact'), deck: grown };
      }
      return { match: link(deck, 'exact', recognition.revisionId) };
    }
    case 'variant': {
      const { deck, added } = recognition;
      const revisions = deck.revisions ?? [];
      if (revisions.length >= MAX_DECK_REVISIONS) return { match: link(deck, 'variant') };
      const revision: DeckRevision = {
        id: deps.newId(),
        added: [...added].slice(0, 30),
        removed: [],
        createdAt: at,
      };
      const updated = { ...deck, revisions: [...revisions, revision], updatedAt: at };
      return { match: link(updated, 'variant', revision.id), deck: updated };
    }
    case 'unknown': {
      const mainboard = mergeObserved([], observed);
      const deck: Deck = {
        id: deps.newId(),
        name: detectedDeckName(mainboard, deps.archetype?.name),
        format: match.format,
        ...(deps.archetype ? { archetypeId: deps.archetype.id } : {}),
        mainboard,
        sideboard: [],
        createdAt: at,
        updatedAt: at,
        origin: 'detected',
      };
      return { match: link(deck, 'detected'), deck };
    }
  }
};

/** The player's own cards seen in game 1 (the main deck, before any sideboarding). */
export const observedMainDeck = (match: Match): CardEntry[] =>
  match.games.find((g) => g.number === 1)?.ownCardsSeen?.map((e) => ({ ...e })) ?? [];
