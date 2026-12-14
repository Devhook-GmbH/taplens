import { describe, expect, it } from 'vitest';
import { createBackup, filterMatches, gameScore, matchesToCsv, parseBackup } from '../domain/history.ts';
import { summarizePerformance } from '../domain/stats.ts';
import type { Deck } from '../schemas/deck.ts';
import type { Match } from '../schemas/match.ts';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const match = (n: number, overrides: Partial<Match> = {}): Match => ({
  id: id(n),
  startedAt: `2026-12-${String(n).padStart(2, '0')}T20:00:00.000Z`,
  format: 'modern',
  games: [
    { number: 1, onThePlay: true, result: 'win', opponentCardsSeen: [] },
    { number: 2, onThePlay: false, result: 'loss', opponentCardsSeen: [] },
    { number: 3, onThePlay: true, result: 'win', opponentCardsSeen: [] },
  ],
  result: 'win',
  ...overrides,
});
const deck: Deck = {
  id: id(99),
  name: 'Burn, "fast"',
  format: 'modern',
  mainboard: [{ name: 'Lightning Bolt', count: 4 }],
  sideboard: [],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('history filters and summaries', () => {
  const all = [
    match(1, { deckId: id(99) }),
    match(2, { format: 'pauper', result: 'loss', opponentArchetypeId: 'pauper-affinity' }),
    match(3, { deckId: id(99), result: 'draw' }),
  ];

  it('filters by deck (incl. "no deck"), format, result, archetype and period', () => {
    expect(filterMatches(all, { deckId: id(99) }).map((m) => m.id)).toEqual([id(1), id(3)]);
    expect(filterMatches(all, { deckId: '' }).map((m) => m.id)).toEqual([id(2)]);
    expect(filterMatches(all, { format: 'pauper' })).toHaveLength(1);
    expect(filterMatches(all, { result: 'draw' }).map((m) => m.id)).toEqual([id(3)]);
    expect(filterMatches(all, { opponentArchetypeId: 'pauper-affinity' })).toHaveLength(1);
    expect(
      filterMatches(all, { from: '2026-12-02T00:00:00.000Z', to: '2026-12-02T23:59:59.999Z' }),
    ).toHaveLength(1);
    expect(filterMatches(all, {})).toHaveLength(3);
  });

  it('filters by deck revision, with "" for the deck as saved', () => {
    const revision = '00000000-0000-4000-8000-0000000000ee';
    const list = [match(1, { deckId: id(99), deckRevisionId: revision }), match(2, { deckId: id(99) })];
    expect(filterMatches(list, { deckRevisionId: revision }).map((m) => m.id)).toEqual([id(1)]);
    expect(filterMatches(list, { deckRevisionId: '' }).map((m) => m.id)).toEqual([id(2)]);
  });

  it('scores games and summarises by format', () => {
    expect(gameScore(all[0] as Match)).toEqual({ won: 2, lost: 1 });
    const byFormat = summarizePerformance(all).byFormat;
    expect(byFormat.get('modern')).toMatchObject({ wins: 1, draws: 1, winRate: 1 });
    expect(byFormat.get('pauper')).toMatchObject({ losses: 1, winRate: 0 });
  });
});

describe('matchesToCsv', () => {
  it('writes one row per match with resolved deck names, quoting and CRLF', () => {
    const csv = matchesToCsv(
      [match(1, { deckId: id(99), endedAt: '2026-12-01T20:30:00.000Z' })],
      new Map([[id(99), deck.name]]),
    );
    expect(csv.split('\r\n')).toEqual([
      'started_at,ended_at,format,deck,opponent_archetype,result,games_won,games_lost,game1_on_the_play',
      '2026-12-01T20:00:00.000Z,2026-12-01T20:30:00.000Z,modern,"Burn, ""fast""",,win,2,1,true',
    ]);
  });

  it('neutralises spreadsheet formulas (CSV injection)', () => {
    const csv = matchesToCsv(
      [match(1, { deckId: id(99) }), match(2, { opponentArchetypeId: '@SUM(A1)', games: [] })],
      new Map([[id(99), '=HYPERLINK("x")']]),
    );
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain("'@SUM(A1)");
    expect(csv).not.toMatch(/,=|,@|,\+/);
  });
});

describe('backup', () => {
  it('round-trips matches and decks', () => {
    const backup = createBackup([match(1)], [deck], new Date('2026-12-13T22:00:00.000Z'));
    expect(parseBackup(JSON.stringify(backup))).toEqual({
      ok: true,
      matches: [match(1)],
      decks: [deck],
      skipped: 0,
    });
  });

  it('skips invalid rows, rejects foreign files and non-JSON', () => {
    const backup = {
      ...createBackup([match(1)], [deck], new Date(0)),
      matches: [match(1), { id: 'nope' }],
      decks: [{ ...deck, name: '' }],
    };
    expect(parseBackup(JSON.stringify(backup))).toMatchObject({ ok: true, skipped: 2, decks: [] });
    expect(parseBackup('{"app":"other","version":1}')).toEqual({ ok: false, reason: 'not-a-backup' });
    expect(parseBackup(JSON.stringify({ ...backup, extra: true }))).toEqual({
      ok: false,
      reason: 'not-a-backup',
    });
    expect(parseBackup('not json')).toEqual({ ok: false, reason: 'not-json' });
  });
});
