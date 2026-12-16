import { cardKey, isBasicLand } from '../metagame/card-key.ts';
import type { CardEntry, Format } from '../schemas/card.ts';
import type { Deck } from '../schemas/deck.ts';
import { listDiff, revisionList } from './deck-lists.ts';

/*
 * The command zone and deck lists (Commander, Duel Commander, Brawl…). The game client lists a
 * singleton deck in two ways: a saved deck counts its commander(s) in the deck (100 cards), while
 * the list registered for a match (and the sideboarding prompt) holds the library only (99): the
 * commander starts the game in the command zone. The same deck, unchanged, must never read as a
 * revision "−1" (or "+1" the other way round).
 */

/** Most cards a deck starts with in the command zone: two partners, or a commander and its background. */
export const MAX_COMMAND_ZONE_CARDS = 2;

const COMMAND_ZONE_FORMATS: ReadonlySet<Format> = new Set<Format>(['commander', 'brawl']);

/** Every card but basic lands once: a highlander list, which may have a command zone whatever its format label. */
const isSingleton = (list: readonly CardEntry[]) => list.every((e) => e.count === 1 || isBasicLand(e.name));

/**
 * The cards `full` has and `played` leaves out because they start the game in the command zone, or
 * null. Only for a deck that can have a command zone (one of `formats` is Commander or Brawl, or
 * `full` is a singleton list), and only when nothing else differs: 1–MAX_COMMAND_ZONE_CARDS single
 * non-basic copies missing, nothing added. Two equal lists give null too (nothing is left out).
 */
export const commandZoneOmission = (
  full: readonly CardEntry[],
  played: readonly CardEntry[],
  formats: readonly Format[] = [],
): CardEntry[] | null => {
  if (!formats.some((f) => COMMAND_ZONE_FORMATS.has(f)) && !isSingleton(full)) return null;
  const { added, removed } = listDiff(full, played);
  if (added.length > 0 || removed.length === 0 || removed.length > MAX_COMMAND_ZONE_CARDS) return null;
  return removed.every((e) => e.count === 1 && !isBasicLand(e.name)) ? removed : null;
};

/** The same deck: equal lists, or `saved` with its command zone and `played` without it. */
export const sameDeckList = (
  saved: readonly CardEntry[],
  played: readonly CardEntry[],
  formats: readonly Format[] = [],
): boolean => {
  const { added, removed } = listDiff(saved, played);
  if (added.length === 0 && removed.length === 0) return true;
  return commandZoneOmission(saved, played, formats) !== null;
};

/**
 * The deck without the revisions that only left its command zone out (recorded before command-zone
 * lists were told apart: a phantom "+0/−1" on an unchanged Commander deck). Its current revision
 * falls back to the base list when it was one of them. Matches still pointing at one count as the
 * base list (stats.ts). `changed` = something was dropped: the caller saves the deck.
 */
export const withoutCommandZoneRevisions = (deck: Deck): { deck: Deck; changed: boolean } => {
  const revisions = deck.revisions ?? [];
  const phantom = new Set(
    revisions
      .filter(
        (r) =>
          r.added.length === 0 &&
          commandZoneOmission(deck.mainboard, revisionList(deck, r), [deck.format]) !== null,
      )
      .map((r) => r.id),
  );
  if (phantom.size === 0) return { deck, changed: false };
  const { revisions: _, currentRevisionId, ...rest } = deck;
  const kept = revisions.filter((r) => !phantom.has(r.id));
  return {
    deck: {
      ...rest,
      ...(kept.length > 0 ? { revisions: kept } : {}),
      ...(currentRevisionId !== undefined && !phantom.has(currentRevisionId) ? { currentRevisionId } : {}),
    },
    changed: true,
  };
};

/**
 * The deck with `cards` put back: its command zone, which the list it plays now leaves out. A card
 * the current revision took out is given back to that revision (a phantom "−1" next to a real
 * edit: `+1/−2` becomes `+1/−1`; a revision left with no change is dropped); any other card joins
 * the base list (a deck first saved from a match's list, the library only).
 */
export const withCommandZone = (deck: Deck, cards: readonly CardEntry[]): Deck => {
  const current = deck.revisions?.find((r) => r.id === deck.currentRevisionId);
  let removed = current ? [...current.removed] : [];
  const base = [...deck.mainboard];
  for (const card of cards) {
    const key = cardKey(card.name);
    const taken = removed.find((e) => cardKey(e.name) === key);
    if (taken)
      removed = removed.flatMap((e) =>
        e === taken ? (e.count > 1 ? [{ ...e, count: e.count - 1 }] : []) : [e],
      );
    else base.push({ name: card.name, count: card.count });
  }
  const { revisions: _, currentRevisionId: __, ...rest } = deck;
  const kept = (deck.revisions ?? []).flatMap((r) => {
    if (r !== current) return [r];
    return r.added.length === 0 && removed.length === 0 ? [] : [{ ...r, removed }];
  });
  const stillCurrent = current !== undefined && kept.some((r) => r.id === current.id);
  return {
    ...rest,
    mainboard: base,
    ...(kept.length > 0 ? { revisions: kept } : {}),
    ...(stillCurrent ? { currentRevisionId: current.id } : {}),
  };
};
