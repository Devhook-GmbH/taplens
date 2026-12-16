import {
  type Deck,
  FORMATS,
  type Format,
  type Match,
  summarizePerformance,
  type Record as WinRecord,
} from '@taplens/shared';

/** Formats in the order the Decks filter shows them: the most played on the game client first. */
const PREFERRED: readonly Format[] = ['pauper', 'premodern', 'modern', 'standard', 'pioneer', 'commander'];

/** The formats the player has decks in, once each (no empty pills, no duplicate headings). */
export const deckFormats = (decks: readonly Deck[]): Format[] => {
  const present = new Set(decks.map((d) => d.format));
  const order = [...PREFERRED, ...FORMATS.filter((f) => !PREFERRED.includes(f))];
  return order.filter((f) => present.has(f));
};

export interface DeckRow {
  readonly deck: Deck;
  readonly record: WinRecord;
  /** Finished matches with a result. */
  readonly played: number;
  /** When the deck was last played (ISO), or undefined. */
  readonly lastPlayed: string | undefined;
}

const finished = (m: Match) => m.result !== undefined;

/** One row per deck, the most recently played first (then the most recently updated, then by name). */
export const deckRows = (decks: readonly Deck[], matches: readonly Match[]): DeckRow[] =>
  decks
    .map((deck) => {
      const own = matches.filter((m) => m.deckId === deck.id);
      const record = summarizePerformance(own.filter(finished)).matches;
      const lastPlayed = own.reduce<string | undefined>(
        (last, m) => (last === undefined || m.startedAt > last ? m.startedAt : last),
        undefined,
      );
      return { deck, record, played: record.wins + record.losses + record.draws, lastPlayed };
    })
    .sort(
      (a, b) =>
        (b.lastPlayed ?? b.deck.updatedAt).localeCompare(a.lastPlayed ?? a.deck.updatedAt) ||
        a.deck.name.localeCompare(b.deck.name),
    );

/** Decks of `format` ('all' = every format) whose name, folder or cards contain `query`. */
export const filterDeckRows = (
  rows: readonly DeckRow[],
  filter: { readonly format: Format | 'all'; readonly query: string },
): DeckRow[] => {
  const q = filter.query.trim().toLocaleLowerCase();
  return rows.filter(({ deck }) => {
    if (filter.format !== 'all' && deck.format !== filter.format) return false;
    if (!q) return true;
    const text = [
      deck.name,
      deck.folder ?? '',
      ...deck.mainboard.map((e) => e.name),
      ...deck.sideboard.map((e) => e.name),
    ];
    return text.some((t) => t.toLocaleLowerCase().includes(q));
  });
};

export interface TrendPoint {
  readonly matchId: string;
  readonly startedAt: string;
  readonly result: 'win' | 'loss' | 'draw';
  /** Win rate over the deck's decided matches up to this one (draws excluded); null before any. */
  readonly rate: number | null;
}

/** The deck's win rate after each finished match, oldest first (the trend chart). */
export const winRateTrend = (matches: readonly Match[]): TrendPoint[] => {
  let wins = 0;
  let decided = 0;
  return [...matches]
    .filter(finished)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id))
    .map((m) => {
      const result = m.result as TrendPoint['result'];
      if (result !== 'draw') decided++;
      if (result === 'win') wins++;
      return { matchId: m.id, startedAt: m.startedAt, result, rate: decided === 0 ? null : wins / decided };
    });
};
