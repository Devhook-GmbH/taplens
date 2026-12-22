import { type Match, type MatchDraft, MatchSchema } from '@taplens/shared';
import { describe, expect, it, vi } from 'vitest';
import { ADOPT_WITHIN_MS, createMatchDrafts, OWN_DRAFT_TTL_MS } from './match-drafts';

const MATCH_ID = '00000000-0000-4000-8000-0000000000d1';

/** A Bo3 at 1–0 between games (game 1 decided, game 2 not started). */
const draft = (over: Partial<MatchDraft> = {}, id = MATCH_ID): MatchDraft => ({
  session: {
    match: {
      id,
      startedAt: '2026-12-22T20:00:00.000Z',
      format: 'pauper',
      games: [{ number: 1, onThePlay: true, result: 'win', opponentCardsSeen: ['Counterspell'] }],
    },
    gameOpen: false,
    winsNeeded: 2,
    offset: { wins: 0, losses: 0 },
    pendingPlans: [],
  },
  mains: [[1, [{ name: 'Island', count: 60 }]]],
  ...over,
});

const setup = (initial: unknown = {}) => {
  let stored: unknown = initial;
  let now = Date.UTC(2026, 11, 22, 21, 0, 0);
  const saved: Match[] = [];
  const report = vi.fn();
  const drafts = createMatchDrafts({
    storage: {
      getValue: async () => stored,
      setValue: async (value) => {
        stored = structuredClone(value);
      },
    },
    now: () => now,
    saveMatch: async (match) => {
      saved.push(MatchSchema.parse(match));
    },
    report,
  });
  return {
    drafts,
    saved,
    report,
    stored: () => stored as Record<string, { tabId: number | null }>,
    later: (ms: number) => {
      now += ms;
    },
  };
};

describe('match drafts (the background keeps each tab’s match in progress, ADR-0060)', () => {
  it('gives a reloaded tab its own draft back, marked as its own', async () => {
    const { drafts } = setup();
    await drafts.save(7, draft());
    expect(await drafts.take(7)).toEqual({ key: MATCH_ID, draft: draft(), ageMs: 0, own: true });
    expect(await drafts.take(8)).toBeNull(); // another open tab: never someone else's live match
  });

  it('keeps only valid drafts: a malformed one is refused on write and dropped on read', async () => {
    const { drafts, stored, report } = setup({ [MATCH_ID]: { tabId: 1, savedAt: 0, draft: { nope: true } } });
    await drafts.save(7, { session: { match: { id: 'x' } } });
    expect(await drafts.take(1)).toBeNull();
    expect(stored()).toEqual({});
    expect(report).toHaveBeenCalledWith('warn', 'drafts.corrupt', expect.any(String));
  });

  it('clears the tab’s draft once its match is saved', async () => {
    const { drafts, saved } = setup();
    await drafts.save(7, draft());
    await drafts.clear(7);
    expect(await drafts.take(7)).toBeNull();
    expect(saved).toEqual([]);
  });

  it('lets a new tab continue the match of a tab closed by mistake, one tab only', async () => {
    const { drafts, later } = setup();
    await drafts.save(7, draft());
    await drafts.orphanTab(7);
    later(60_000);
    expect(await drafts.take(9)).toMatchObject({ key: MATCH_ID, own: false, ageMs: 60_000 });
    expect(await drafts.take(10)).toMatchObject({ key: MATCH_ID, own: false });
    expect(await drafts.claim(9, MATCH_ID)).toBe(true);
    // Every open tab shows the match; the one that claimed it first plays it.
    expect(await drafts.claim(10, MATCH_ID)).toBe(false);
    expect(await drafts.take(9)).toMatchObject({ own: true });
    // A tab that plays another match never ends one a live tab continues.
    await drafts.release(10, MATCH_ID);
    expect(await drafts.take(9)).toMatchObject({ key: MATCH_ID });
  });

  it('ends as left a closed tab’s match nobody took back in time: decided games saved', async () => {
    const { drafts, saved, later } = setup();
    await drafts.save(7, draft({ chosen: 'pauper-affinity' }));
    await drafts.orphanTab(7);
    later(ADOPT_WITHIN_MS + 1);
    expect(await drafts.take(9)).toBeNull();
    expect(saved).toEqual([
      expect.objectContaining({ id: MATCH_ID, result: 'win', opponentArchetypeId: 'pauper-affinity' }),
    ]);
  });

  it('ends a draft the tab rejected (the client shows another match): saved as left', async () => {
    const { drafts, saved } = setup();
    await drafts.save(7, draft());
    await drafts.release(7, MATCH_ID);
    expect(saved).toHaveLength(1);
    expect(await drafts.take(7)).toBeNull();
  });

  it('drops a match without any decided game instead of saving an empty one', async () => {
    const { drafts, saved } = setup();
    const open = draft();
    await drafts.save(7, {
      ...open,
      session: {
        ...open.session,
        gameOpen: true,
        match: { ...open.session.match, games: [{ number: 1, onThePlay: true, opponentCardsSeen: [] }] },
      },
    });
    await drafts.release(7, MATCH_ID);
    expect(saved).toEqual([]);
  });

  it('a new browser session: no tab id means anything, every draft waits for a tab', async () => {
    const { drafts } = setup();
    await drafts.save(7, draft());
    await drafts.orphanAll();
    expect(await drafts.take(7)).toMatchObject({ own: false });
  });

  it('a tab that starts another match leaves its old draft to the sweep, as a closed tab’s', async () => {
    const { drafts, stored, saved, later } = setup();
    const other = '00000000-0000-4000-8000-0000000000d2';
    await drafts.save(7, draft());
    later(1_000);
    await drafts.save(7, draft({}, other));
    expect(stored()[MATCH_ID]?.tabId).toBeNull();
    expect(await drafts.take(7)).toMatchObject({ key: other, own: true });
    later(ADOPT_WITHIN_MS);
    await drafts.sweep();
    expect(saved.map((m) => m.id)).toEqual([MATCH_ID]);
  });

  it('even a tab left open on a match ends it after OWN_DRAFT_TTL_MS', async () => {
    const { drafts, saved, later } = setup();
    await drafts.save(7, draft());
    later(OWN_DRAFT_TTL_MS + 1);
    await drafts.sweep();
    expect(saved).toHaveLength(1);
  });

  it('reports a match it could not save, and still forgets it (no endless retry)', async () => {
    const { drafts, report, later, stored } = setup();
    const failing = createMatchDrafts({
      storage: {
        getValue: async () => stored(),
        setValue: async () => undefined,
      },
      now: () => Date.UTC(2026, 11, 23),
      saveMatch: async () => {
        throw new Error('quota');
      },
      report,
    });
    await drafts.save(7, draft());
    await drafts.orphanTab(7);
    later(0);
    await failing.sweep();
    expect(report).toHaveBeenCalledWith('warn', 'drafts.finish-failed', expect.any(String));
  });
});
