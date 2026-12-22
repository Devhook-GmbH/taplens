import { describe, expect, it } from 'vitest';
import { type MatchObservation, MatchSession } from '../domain/match-session.ts';
import { MatchSchema } from '../schemas/match.ts';

const session = (winsNeeded?: number) => {
  let tick = 0;
  let id = 0;
  return new MatchSession({
    now: () => new Date(Date.UTC(2026, 11, 13, 20, 0, tick++)),
    newId: () => `00000000-0000-4000-8000-${String(++id).padStart(12, '0')}`,
    ...(winsNeeded === undefined ? {} : { winsNeeded }),
  });
};
const play = (s: MatchSession, observations: MatchObservation[]) => observations.map((o) => s.observe(o));

describe('MatchSession (match lifecycle, DOM-agnostic)', () => {
  it('builds a best-of-three match game by game and completes it when decided', () => {
    const s = session();
    const events = play(s, [
      { type: 'game-started', onThePlay: true, format: 'modern' },
      { type: 'opponent-card-seen', name: 'Urza’s Tower' },
      { type: 'opponent-card-seen', name: 'Urza’s Tower' }, // same card again: counted once
      { type: 'opponent-card-seen', name: '  Karn Liberated ' },
      { type: 'game-ended', result: 'loss' },
      { type: 'game-started', onThePlay: true },
      { type: 'game-ended', result: 'win' },
      { type: 'game-started', onThePlay: false },
      { type: 'opponent-card-seen', name: 'Chalice of the Void' },
      { type: 'game-ended', result: 'win' },
    ]);
    const completed = events.at(-1);
    expect(events.slice(0, -1).every((e) => e === null)).toBe(true);
    expect(completed?.type).toBe('match-completed');
    if (completed?.type !== 'match-completed') return;
    expect(MatchSchema.parse(completed.match)).toEqual(completed.match);
    expect(completed.match).toMatchObject({
      id: '00000000-0000-4000-8000-000000000001',
      format: 'modern',
      result: 'win',
      startedAt: '2026-12-13T20:00:00.000Z',
      endedAt: '2026-12-13T20:00:01.000Z',
      games: [
        { number: 1, onThePlay: true, result: 'loss', opponentCardsSeen: ['Urza’s Tower', 'Karn Liberated'] },
        { number: 2, onThePlay: true, result: 'win', opponentCardsSeen: [] },
        { number: 3, onThePlay: false, result: 'win', opponentCardsSeen: ['Chalice of the Void'] },
      ],
    });
    expect(s.current).toBeNull(); // ready for the next match
  });

  it('completes a 2–0 without a third game and starts the next match with a new id', () => {
    const s = session();
    play(s, [
      { type: 'game-started', onThePlay: false },
      { type: 'game-ended', result: 'win' },
      { type: 'game-started', onThePlay: true },
    ]);
    const done = s.observe({ type: 'game-ended', result: 'win' });
    expect(done).toMatchObject({ type: 'match-completed', match: { result: 'win', format: 'other' } });
    s.observe({ type: 'game-started', onThePlay: true });
    expect(s.current?.id).toBe('00000000-0000-4000-8000-000000000002');
  });

  it('saves a match left after a finished game (concession), with the games played so far', () => {
    const s = session();
    play(s, [
      { type: 'game-started', onThePlay: true },
      { type: 'game-ended', result: 'loss' },
      { type: 'game-started', onThePlay: false },
    ]);
    const left = s.observe({ type: 'left' });
    expect(left).toMatchObject({ type: 'match-completed', match: { result: 'loss' } });
    if (left?.type === 'match-completed') expect(left.match.games[1]).not.toHaveProperty('result');
  });

  it('discards a match left before any game finished, and ignores "left" between matches', () => {
    const s = session();
    s.observe({ type: 'game-started', onThePlay: true });
    expect(s.observe({ type: 'left' })).toEqual({ type: 'match-discarded' });
    expect(s.observe({ type: 'left' })).toBeNull();
  });

  it('tolerates stray observations: card or result outside a game, duplicate game over', () => {
    const s = session();
    expect(s.observe({ type: 'opponent-card-seen', name: 'Opt' })).toBeNull();
    expect(s.observe({ type: 'game-ended', result: 'win' })).toBeNull();
    expect(s.current).toBeNull();
    play(s, [
      { type: 'game-started', onThePlay: true },
      { type: 'game-ended', result: 'win' },
    ]);
    expect(s.observe({ type: 'game-ended', result: 'loss' })).toBeNull(); // duplicate: ignored
    s.observe({ type: 'opponent-card-seen', name: 'Opt' }); // between games: not attributed
    expect(s.current?.games).toEqual([{ number: 1, onThePlay: true, result: 'win', opponentCardsSeen: [] }]);
  });

  it('rejects blank or oversized card names and caps cards per game', () => {
    const s = session();
    s.observe({ type: 'game-started', onThePlay: true });
    s.observe({ type: 'opponent-card-seen', name: '   ' });
    s.observe({ type: 'opponent-card-seen', name: 'x'.repeat(201) });
    for (let i = 0; i < 250; i++) s.observe({ type: 'opponent-card-seen', name: `Card ${i}` });
    expect(s.current?.games[0]?.opponentCardsSeen).toHaveLength(200);
  });

  it('falls back to format "other" for an unknown format and closes at the five-game cap', () => {
    const s = session(5);
    s.observe({ type: 'game-started', onThePlay: true, format: 'oathbreaker' as never });
    expect(s.current?.format).toBe('other');
    for (let g = 0; g < 4; g++) {
      s.observe({ type: 'game-ended', result: 'draw' });
      s.observe({ type: 'game-started', onThePlay: g % 2 === 0 });
    }
    s.observe({ type: 'game-ended', result: 'draw' });
    const sixth = s.observe({ type: 'game-started', onThePlay: true });
    expect(sixth).toMatchObject({ type: 'match-completed', match: { result: 'draw' } });
    if (sixth?.type === 'match-completed') expect(sixth.match.games).toHaveLength(5);
  });

  it('keeps an unfinished game when a new one starts without a result', () => {
    const s = session();
    play(s, [
      { type: 'game-started', onThePlay: true },
      { type: 'game-started', onThePlay: false },
      { type: 'game-ended', result: 'win' },
    ]);
    expect(s.current?.games.map((g) => g.result ?? null)).toEqual([null, 'win']);
  });

  it('flags a practice match against a bot, said before or during the match (ADR-0060)', () => {
    const before = session(1);
    const saved = play(before, [
      { type: 'players', vsBot: true },
      { type: 'game-started', onThePlay: true },
      { type: 'game-ended', result: 'win' },
    ]).at(-1);
    expect(saved).toMatchObject({ type: 'match-completed', match: { vsBot: true } });
    if (saved?.type === 'match-completed') expect(MatchSchema.parse(saved.match)).toEqual(saved.match);

    const during = session(1);
    play(during, [
      { type: 'game-started', onThePlay: true },
      { type: 'players', vsBot: true },
    ]);
    expect(during.current?.vsBot).toBe(true);
    // Corrected by a later answer (the client's details read again): no flag left behind.
    during.observe({ type: 'players', vsBot: false });
    expect(during.current).not.toHaveProperty('vsBot');
  });

  it('never carries a bot flag over to the next match', () => {
    const s = session(1);
    play(s, [
      { type: 'players', vsBot: true },
      { type: 'game-started', onThePlay: true },
      { type: 'game-ended', result: 'loss' },
    ]);
    const next = play(s, [
      { type: 'game-started', onThePlay: false },
      { type: 'game-ended', result: 'win' },
    ]).at(-1);
    expect(next).toMatchObject({ type: 'match-completed' });
    expect(next?.type === 'match-completed' && (next.match.vsBot ?? false)).toBe(false);
    // A flag said for a match that never started is dropped with it when the viewer leaves.
    play(s, [{ type: 'players', vsBot: true }, { type: 'left' }]);
    const human = play(s, [
      { type: 'game-started', onThePlay: true },
      { type: 'game-ended', result: 'win' },
    ]).at(-1);
    expect(human).toMatchObject({ type: 'match-completed' });
    expect(human?.type === 'match-completed' && (human.match.vsBot ?? false)).toBe(false);
  });

  it('holds a game the client names but we do not support against the deck size (ADR-0061)', () => {
    const s = session(1);
    s.observe({ type: 'format', format: 'other', source: 'protocol' }); // Canadian Highlander
    s.observe({ type: 'game-started', onThePlay: true });
    s.observe({ type: 'format', format: 'commander', source: 'deck-size' }); // a 100-card deck
    expect(s.current).toMatchObject({ format: 'other', formatSource: 'protocol' });
    // 'other' from anywhere else says nothing.
    const t = session(1);
    t.observe({ type: 'game-started', onThePlay: true });
    t.observe({ type: 'format', format: 'other', source: 'deck-size' });
    t.observe({ type: 'format', format: 'commander', source: 'deck-size' });
    expect(t.current).toMatchObject({ format: 'commander', formatSource: 'deck-size' });
  });

  it('takes the games per match from the match details when the stream says none (ADR-0061)', () => {
    // A Bo1 decided before the details came: it ends then.
    const late = session();
    play(late, [
      { type: 'game-started', onThePlay: true },
      { type: 'game-ended', result: 'win' },
    ]);
    expect(late.observe({ type: 'best-of', games: 1 })).toMatchObject({ type: 'match-completed' });
    // The client's own count at game start wins over the details'.
    const both = session();
    both.observe({ type: 'best-of', games: 1 });
    play(both, [{ type: 'game-started', onThePlay: true, bestOf: 3 }]);
    expect(both.observe({ type: 'game-ended', result: 'win' })).toBeNull();
    // Nonsense is ignored; a count said for a match that never started is dropped on leaving.
    const odd = session();
    expect(odd.observe({ type: 'best-of', games: 0 })).toBeNull();
    odd.observe({ type: 'best-of', games: 1 });
    odd.observe({ type: 'left' });
    play(odd, [{ type: 'game-started', onThePlay: true }]);
    expect(odd.observe({ type: 'game-ended', result: 'win' })).toBeNull();
  });

  it('records whether the match is ranked, said before or during it, never carried over (ADR-0062)', () => {
    const s = session(1);
    s.observe({ type: 'ranked', ranked: true });
    const first = play(s, [
      { type: 'game-started', onThePlay: true },
      { type: 'game-ended', result: 'win' },
    ]).at(-1);
    expect(first).toMatchObject({ type: 'match-completed', match: { ranked: true } });
    if (first?.type === 'match-completed') expect(MatchSchema.parse(first.match)).toEqual(first.match);
    play(s, [{ type: 'game-started', onThePlay: true }]);
    expect(s.current).not.toHaveProperty('ranked');
    s.observe({ type: 'ranked', ranked: false });
    expect(s.current?.ranked).toBe(false);
    const left = session(1);
    play(left, [
      { type: 'ranked', ranked: true },
      { type: 'left' },
      { type: 'game-started', onThePlay: true },
    ]);
    expect(left.current).not.toHaveProperty('ranked');
  });
});
