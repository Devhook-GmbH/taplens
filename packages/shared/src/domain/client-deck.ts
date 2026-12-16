import type { CardEntry, Format } from '../schemas/card.ts';
import { type Deck, type DeckRevision, MAX_DECK_REVISIONS } from '../schemas/deck.ts';
import type { DeckLink } from '../schemas/match.ts';
import { commandZoneOmission, sameDeckList, withoutCommandZoneRevisions } from './command-zone.ts';
import { cardsFingerprint } from './deck-fingerprint.ts';
import { currentList, listDiff, revisionList } from './deck-lists.ts';
import { detectedDeckName } from './deck-recognition.ts';
import { linkedDeck, MAX_REVISION_ENTRIES } from './deck-sync.ts';

/**
 * The deck the game client says the player is playing (ADR-0025), reconciled with the saved decks.
 * Pure: the caller passes the stored decks and saves what comes back. Unlike recognition from cards
 * seen in play (deck-recognition.ts), the input is a COMPLETE main deck, so removed copies are known.
 *
 * When the client also named the deck the player selected (`externalId`, ADR-0030), that persistent
 * deck decides: its local deck (the one that follows it, deck-sync.ts `linkedDeck`) is the deck
 * played, however many cards were edited since: its list played is its current list, base list, a
 * known revision, a new revision, or (a change too large for one) a new local deck that continues it
 * and supersedes it. Its sideboard follows the client. A deck linked to ANOTHER client deck is never
 * a candidate, even with the very same cards. Without a linked deck yet, the steps below run among
 * the others and the deck found is linked to the client's id.
 *
 * Without the client's id, by the list alone (superseded decks are history, never candidates):
 *  1. Same list as a saved deck (its current list, base list or one of its revisions): that deck,
 *     pointed at the list played (a synced deck follows the client).
 *  2. A detected deck (partial list grown from play) whose every copy is in the list: completed with
 *     the full list and the sideboard.
 *  3. Close to a saved deck (at most MAX_CLIENT_CHANGES copies in + out, and at least
 *     MIN_CLIENT_OVERLAP of the copies shared): a revision `+X / −Y` against its base list, which
 *     becomes the current one.
 *  4. Otherwise a new deck, read from the client ('synced').
 * Ties go to the deck with the same sideboard, then the same format, then the most recently updated
 * deck, then the id. The sideboard is filled when the deck has
 * none (match details list the main deck only; the sideboarding prompt tells the sideboard).
 *
 * Command zone (command-zone.ts): the client's list of a Commander deck is its library only (99),
 * a saved deck counts its commander(s) too (100). A saved list that differs from the client's only
 * by its commander(s) is the same list: never a revision. Revisions recorded that way before (a
 * phantom "+0/−1") are dropped from the decks on the way.
 */
export const MAX_CLIENT_CHANGES = 15;
export const MIN_CLIENT_OVERLAP = 0.75;

export interface ClientDeckInput {
  readonly format: Format;
  readonly mainboard: readonly CardEntry[];
  readonly sideboard: readonly CardEntry[];
  /** The client's own id of the deck the player selected for this match, when known (ADR-0030). */
  readonly externalId?: string;
}

/** What the overlay says about the deck: the list played vs the saved deck. */
export type DeckBadge =
  | { readonly kind: 'exact' }
  | { readonly kind: 'synced' }
  | { readonly kind: 'revision'; readonly added: number; readonly removed: number };

/** How a match is linked to the reconciled deck. */
export type ClientDeckLink = Extract<DeckLink, 'exact' | 'variant' | 'detected'>;

export interface ClientDeckResolution {
  readonly deck: Deck;
  /** The deck changed (new, completed, revision recorded or selected, sideboard filled): save it. */
  readonly save: boolean;
  readonly link: ClientDeckLink;
  readonly revisionId?: string;
  readonly badge: DeckBadge;
  /** The client deck's previous local deck, now superseded by `deck` (ADR-0030): save it too. */
  readonly superseded?: Deck;
}

const copies = (entries: readonly CardEntry[]) => entries.reduce((n, e) => n + e.count, 0);
const sameList = (a: readonly CardEntry[], b: readonly CardEntry[]) => {
  const { added, removed } = listDiff(a, b);
  return added.length === 0 && removed.length === 0;
};
const clean = (entries: readonly CardEntry[], max: number) =>
  entries.slice(0, max).map(({ name, count }) => ({ name, count: Math.min(count, 250) }));

const compatible = (deck: Deck, format: Format) =>
  format === 'other' || deck.format === 'other' || deck.format === format;

const revisionBadge = (r: DeckRevision): DeckBadge => ({
  kind: 'revision',
  added: copies(r.added),
  removed: copies(r.removed),
});

const baseBadge = (deck: Deck): DeckBadge =>
  deck.origin === 'synced' ? { kind: 'synced' } : { kind: 'exact' };

export const reconcileClientDeck = (
  decks: readonly Deck[],
  input: ClientDeckInput,
  deps: { readonly now: () => Date; readonly newId: () => string; readonly name?: string },
): ClientDeckResolution => {
  const at = deps.now().toISOString();
  const mainboard = clean(input.mainboard, 250);
  const sideboard = clean(input.sideboard, 30);
  // Among decks with the same main deck, the one with this sideboard, then this exact format, is the
  // deck played (ADR-0030): two tunings of one list stay two decks.
  const sidePrint = sideboard.length > 0 ? cardsFingerprint(sideboard) : null;
  const rank = (d: Deck) =>
    (sidePrint !== null && cardsFingerprint(d.sideboard) === sidePrint ? 0 : 2) +
    (d.format === input.format ? 0 : 1);
  const externalId = input.externalId;
  // Phantom command-zone revisions dropped; a deck that lost one is saved when it is the one played.
  const healed = new Set<string>();
  const known = decks.map((d) => {
    const result = withoutCommandZoneRevisions(d);
    if (result.changed) healed.add(d.id);
    return result.deck;
  });
  /** `list` (one of the deck's lists) is the list played, its command zone aside. */
  const same = (deck: Deck, list: readonly CardEntry[]) =>
    sameDeckList(list, mainboard, [deck.format, input.format]);
  const candidates = known
    .filter(
      (d) =>
        compatible(d, input.format) &&
        d.supersededBy === undefined &&
        (externalId === undefined || d.external === undefined || d.external.id === externalId),
    )
    .sort((a, b) => rank(a) - rank(b) || b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));

  /**
   * Fills the sideboard (and the format) the deck lacks; `changed` = something else changed. The
   * client's own deck (`follow`) takes the client's sideboard whenever it differs.
   */
  const finish = (
    deck: Deck,
    changed: boolean,
    link: ClientDeckLink,
    badge: DeckBadge,
    revisionId?: string,
    follow = false,
  ): ClientDeckResolution => {
    let next = deck;
    let save = changed || healed.has(deck.id);
    if (
      sideboard.length > 0 &&
      (deck.sideboard.length === 0 || (follow && !sameList(deck.sideboard, sideboard)))
    ) {
      next = { ...next, sideboard };
      save = true;
    }
    if (deck.format === 'other' && input.format !== 'other') {
      next = { ...next, format: input.format };
      save = true;
    }
    if (save) next = { ...next, updatedAt: at };
    return { deck: next, save, link, badge, ...(revisionId === undefined ? {} : { revisionId }) };
  };

  const fresh = (name: string, extra: Partial<Deck> = {}): Deck => ({
    id: deps.newId(),
    name: name.slice(0, 120),
    format: input.format,
    mainboard,
    sideboard,
    createdAt: at,
    updatedAt: at,
    origin: 'synced',
    ...extra,
  });

  /** The client's own deck, known by its id: the list played is one of its lists, or continues it. */
  const follow = (deck: Deck): ClientDeckResolution => {
    const current = deck.revisions?.find((r) => r.id === deck.currentRevisionId);
    if (same(deck, currentList(deck)))
      return finish(
        deck,
        false,
        'exact',
        current ? revisionBadge(current) : baseBadge(deck),
        current?.id,
        true,
      );
    if (same(deck, deck.mainboard)) {
      const { currentRevisionId: _, ...base } = deck;
      return finish(base, true, 'exact', baseBadge(deck), undefined, true);
    }
    const revision = deck.revisions?.find((r) => same(deck, revisionList(deck, r)));
    if (revision)
      return finish(
        { ...deck, currentRevisionId: revision.id },
        true,
        'variant',
        revisionBadge(revision),
        revision.id,
        true,
      );
    const revisions = deck.revisions ?? [];
    const { added, removed } = listDiff(deck.mainboard, mainboard);
    if (
      added.length <= MAX_REVISION_ENTRIES &&
      removed.length <= MAX_REVISION_ENTRIES &&
      revisions.length < MAX_DECK_REVISIONS
    ) {
      const revision: DeckRevision = { id: deps.newId(), added, removed, createdAt: at };
      return finish(
        { ...deck, revisions: [...revisions, revision], currentRevisionId: revision.id },
        true,
        'variant',
        revisionBadge(revision),
        revision.id,
        true,
      );
    }
    // Too large for a revision: a new local deck continues the same client deck.
    const successor = fresh(deck.name, {
      format: input.format === 'other' ? deck.format : input.format,
      ...(deck.external ? { external: deck.external } : {}),
      ...(deck.folder ? { folder: deck.folder } : {}),
      ...(deck.archetypeId ? { archetypeId: deck.archetypeId } : {}),
    });
    return {
      deck: successor,
      save: true,
      link: 'detected',
      badge: { kind: 'synced' },
      superseded: { ...deck, supersededBy: successor.id, updatedAt: at },
    };
  };

  /** Without the client's id: by the list alone. */
  const byList = (): ClientDeckResolution => {
    // 1. The same list: current first, then the base list, then any revision.
    for (const deck of candidates) {
      const current = deck.revisions?.find((r) => r.id === deck.currentRevisionId);
      if (same(deck, currentList(deck)))
        return finish(deck, false, 'exact', current ? revisionBadge(current) : baseBadge(deck), current?.id);
    }
    for (const deck of candidates) {
      if (deck.origin === 'detected') continue;
      if (same(deck, deck.mainboard)) {
        const { currentRevisionId: _, ...base } = deck;
        return finish(base, true, 'exact', baseBadge(deck));
      }
      const revision = deck.revisions?.find((r) => same(deck, revisionList(deck, r)));
      if (revision)
        return finish(
          { ...deck, currentRevisionId: revision.id },
          true,
          'variant',
          revisionBadge(revision),
          revision.id,
        );
    }

    // 2. A detected (partial) deck the full list contains, its command zone aside (the commander
    //    seen in play is not in the client's list): completed, command zone included.
    for (const d of candidates) {
      if (d.origin !== 'detected' || copies(d.mainboard) === 0) continue;
      const { removed } = listDiff(d.mainboard, mainboard);
      const full = [...mainboard, ...removed];
      if (removed.length === 0 || commandZoneOmission(full, mainboard, [d.format, input.format]))
        return finish({ ...d, mainboard: full, origin: 'synced' }, true, 'exact', { kind: 'synced' });
    }

    // 3. Close to a saved deck: a revision against its base list.
    const size = copies(mainboard);
    const scored = candidates
      .filter((d) => d.origin !== 'detected' && (d.revisions?.length ?? 0) < MAX_DECK_REVISIONS)
      .map((deck) => {
        const { added, removed } = listDiff(currentList(deck), mainboard);
        const changes = copies(added) + copies(removed);
        const shared = size - copies(added);
        return { deck, changes, overlap: shared / Math.max(size, copies(currentList(deck)), 1) };
      })
      .filter((s) => s.changes <= MAX_CLIENT_CHANGES && s.overlap >= MIN_CLIENT_OVERLAP)
      .sort((a, b) => a.changes - b.changes);
    const close = scored[0];
    if (close) {
      const { added, removed } = listDiff(close.deck.mainboard, mainboard);
      if (added.length <= MAX_REVISION_ENTRIES && removed.length <= MAX_REVISION_ENTRIES) {
        const revision: DeckRevision = { id: deps.newId(), added, removed, createdAt: at };
        const deck = {
          ...close.deck,
          revisions: [...(close.deck.revisions ?? []), revision],
          currentRevisionId: revision.id,
        };
        return finish(deck, true, 'variant', revisionBadge(revision), revision.id);
      }
    }

    // 4. A deck the player never saved here: read from the client.
    const deck = fresh(deps.name ?? detectedDeckName(mainboard));
    return { deck, save: true, link: 'detected', badge: { kind: 'synced' } };
  };

  if (externalId !== undefined) {
    const linked = linkedDeck(known, externalId);
    if (linked) return follow(linked);
    // Not linked yet (its saved decks not read): found by its list, then linked to the client's id.
    const found = byList();
    if (found.deck.external) return found;
    return {
      ...found,
      deck: { ...found.deck, external: { source: 'endstep', id: externalId }, updatedAt: at },
      save: true,
    };
  }
  return byList();
};
