import type { Deck, Match } from '@taplens/shared';
import { describe, expect, it } from 'vitest';
import { deckFormats, deckRows, filterDeckRows, winRateTrend } from './deck-insights';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TS = '2026-12-01T00:00:00.000Z';
const make = (n: number, format: Deck['format'], over: Partial<Deck> = {}): Deck => ({
  id: id(n),
  name: `Deck ${n}`,
  format,
  mainboard: [{ name: 'Lightning Bolt', count: 4 }],
  sideboard: [{ name: 'Pyroblast', count: 2 }],
  createdAt: TS,
  updatedAt: TS,
  ...over,
});
const played = (n: number, deckId: string, day: number, result?: Match['result']): Match => ({
  id: id(100 + n),
  startedAt: `2026-12-${String(day).padStart(2, '0')}T10:00:00.000Z`,
  format: 'modern',
  deckId,
  games: [],
  ...(result ? { result } : {}),
});

describe('deck insights', () => {
  it('lists each format with decks once, the usual formats first', () => {
    expect(
      deckFormats([make(1, 'standard'), make(2, 'legacy'), make(3, 'standard'), make(4, 'pauper')]),
    ).toEqual(['pauper', 'standard', 'legacy']);
    expect(deckFormats([])).toEqual([]);
  });

  it('records each deck and orders them by last played, then last updated, then name', () => {
    const a = make(1, 'modern', { name: 'B deck' });
    const b = make(2, 'modern', { name: 'A deck' });
    const c = make(3, 'modern', { updatedAt: '2026-12-20T00:00:00.000Z' });
    const rows = deckRows(
      [a, b, c],
      [played(1, a.id, 5, 'win'), played(2, a.id, 7, 'loss'), played(3, a.id, 9), played(4, b.id, 2, 'draw')],
    );
    expect(rows.map((r) => r.deck.id)).toEqual([c.id, a.id, b.id]);
    const [, ra, rb] = rows;
    // The unfinished match counts for "last played", not for the record.
    expect(ra).toMatchObject({ played: 2, lastPlayed: '2026-12-09T10:00:00.000Z' });
    expect(ra?.record).toMatchObject({ wins: 1, losses: 1, winRate: 0.5 });
    expect(rb?.record).toMatchObject({ draws: 1, winRate: null });
    expect(rows[0]?.lastPlayed).toBeUndefined();
  });

  it('filters by format and by name, folder or card, case-insensitive', () => {
    const rows = deckRows(
      [
        make(1, 'modern', { name: 'Burn' }),
        make(2, 'pauper', { name: 'Faeries', folder: 'League', mainboard: [{ name: 'Ninja', count: 1 }] }),
      ],
      [],
    );
    const names = (format: Parameters<typeof filterDeckRows>[1]['format'], query: string) =>
      filterDeckRows(rows, { format, query }).map((r) => r.deck.name);
    expect(names('all', '')).toEqual(['Burn', 'Faeries']);
    expect(names('pauper', '')).toEqual(['Faeries']);
    expect(names('all', '  league ')).toEqual(['Faeries']);
    expect(names('all', 'PYRO')).toEqual(['Burn', 'Faeries']);
    expect(names('modern', 'ninja')).toEqual([]);
  });

  it('traces the win rate after each finished match, draws counted apart', () => {
    const d = id(1);
    expect(
      winRateTrend([
        played(3, d, 3, 'loss'),
        played(1, d, 1, 'draw'),
        played(2, d, 2, 'win'),
        played(4, d, 4),
      ]),
    ).toEqual([
      { matchId: id(101), startedAt: '2026-12-01T10:00:00.000Z', result: 'draw', rate: null },
      { matchId: id(102), startedAt: '2026-12-02T10:00:00.000Z', result: 'win', rate: 1 },
      { matchId: id(103), startedAt: '2026-12-03T10:00:00.000Z', result: 'loss', rate: 0.5 },
    ]);
  });
});
