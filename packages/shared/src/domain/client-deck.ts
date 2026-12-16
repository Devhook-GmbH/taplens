import type { CardEntry, Format } from '../schemas/card.ts';
import { type Deck, type DeckRevision, MAX_DECK_REVISIONS } from '../schemas/deck.ts';
import type { DeckLink } from '../schemas/match.ts';
import { cardsFingerprint } from './deck-fingerprint.ts';
import { currentList, revisionList } from './deck-lists.ts';
import { detectedDeckName } from './deck-recognition.ts';
import { listDiff, MAX_REVISION_ENTRIES } from './deck-sync.ts';

/**
 * The deck the game client says the player is playing (ADR-0025), reconciled with the saved decks.
 * Pure: the caller passes the stored decks and saves what comes back. Unlike recognition from cards
 * seen in play (deck-recognition.ts), the input is a COMPLETE main deck, so removed copies are known.
 *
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
 */
export const MAX_CLIENT_CHANGES = 15;
export const MIN_CLIENT_OVERLAP = 0.75;

export interface ClientDeckInput {
  readonly format: Format;
  readonly mainboard: readonly CardEntry[];
  readonly sideboard: readonly CardEntry[];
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
  const candidates = decks
    .filter((d) => compatible(d, input.format))
    .sort((a, b) => rank(a) - rank(b) || b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));

  /** Fills the sideboard (and the format) the deck lacks; `changed` = something else changed. */
  const finish = (
    deck: Deck,
    changed: boolean,
    link: ClientDeckLink,
    badge: DeckBadge,
    revisionId?: string,
  ): ClientDeckResolution => {
    let next = deck;
    let save = changed;
    if (deck.sideboard.length === 0 && sideboard.length > 0) {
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

  // 1. The same list: current first, then the base list, then any revision.
  for (const deck of candidates) {
    const current = deck.revisions?.find((r) => r.id === deck.currentRevisionId);
    if (sameList(currentList(deck), mainboard))
      return finish(deck, false, 'exact', current ? revisionBadge(current) : baseBadge(deck), current?.id);
  }
  for (const deck of candidates) {
    if (deck.origin === 'detected') continue;
    if (sameList(deck.mainboard, mainboard)) {
      const { currentRevisionId: _, ...base } = deck;
      return finish(base, true, 'exact', baseBadge(deck));
    }
    const known = deck.revisions?.find((r) => sameList(revisionList(deck, r), mainboard));
    if (known)
      return finish(
        { ...deck, currentRevisionId: known.id },
        true,
        'variant',
        revisionBadge(known),
        known.id,
      );
  }

  // 2. A detected (partial) deck the full list contains: completed.
  const detected = candidates.find(
    (d) =>
      d.origin === 'detected' &&
      copies(d.mainboard) > 0 &&
      listDiff(d.mainboard, mainboard).removed.length === 0,
  );
  if (detected)
    return finish({ ...detected, mainboard, origin: 'synced' }, true, 'exact', { kind: 'synced' });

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
  const deck: Deck = {
    id: deps.newId(),
    name: (deps.name ?? detectedDeckName(mainboard)).slice(0, 120),
    format: input.format,
    mainboard,
    sideboard,
    createdAt: at,
    updatedAt: at,
    origin: 'synced',
  };
  return { deck, save: true, link: 'detected', badge: { kind: 'synced' } };
};
