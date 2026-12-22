import { finishSnapshot, type Match, type MatchDraft, MatchDraftSchema } from '@taplens/shared';
import * as z from 'zod/mini';

/** A tab left on a match this long is taken as gone: the match ends as left (ADR-0060). */
export const OWN_DRAFT_TTL_MS = 6 * 3_600_000;
/** A closed tab's match can be continued in another tab this long after its last change. */
export const ADOPT_WITHIN_MS = 30 * 60_000;

/** One match in progress: the tab playing it (null = closed), when it last changed, the draft. */
const StoredDraftSchema = z.strictObject({
  tabId: z.nullable(z.number().check(z.int(), z.gte(0))),
  savedAt: z.number().check(z.gte(0)),
  draft: MatchDraftSchema,
});
type StoredDraft = z.infer<typeof StoredDraftSchema>;

export interface DraftStoragePort {
  getValue(): Promise<unknown>;
  setValue(value: Record<string, StoredDraft>): Promise<void>;
}

export interface MatchDraftsDeps {
  readonly storage: DraftStoragePort;
  readonly now: () => number;
  /** Saves a match ended from its draft, the way a completed match is saved. */
  readonly saveMatch: (match: Match) => Promise<void>;
  readonly report: (level: 'info' | 'warn', code: string, message: string) => void;
}

export interface TakenDraft {
  readonly key: string;
  readonly draft: MatchDraft;
  readonly ageMs: number;
  /** This tab's own draft (a reload, an update); false = a closed tab's, to be claimed first. */
  readonly own: boolean;
}

/**
 * The matches in progress of this browser (ADR-0060), kept by the background for the tab playing each
 * one, so none is lost when its page goes: a reload or an update continues it in the same tab, a tab
 * closed by mistake in a new one within ADOPT_WITHIN_MS. One no tab takes back in time ends as if the
 * player had left it (saved with the games already decided, else dropped). Local only, validated on
 * every read; keyed by our own match id, never by anything of the game client. Calls run one at a time.
 */
export const createMatchDrafts = (deps: MatchDraftsDeps) => {
  let queue: Promise<unknown> = Promise.resolve();
  const run = <T>(task: (drafts: Map<string, StoredDraft>, now: number) => Promise<T>): Promise<T> => {
    const next = queue.then(async () => {
      const drafts = await read();
      const now = deps.now();
      await sweep(drafts, now);
      const result = await task(drafts, now);
      await deps.storage.setValue(Object.fromEntries(drafts));
      return result;
    });
    queue = next.catch(() => undefined);
    return next;
  };

  const read = async (): Promise<Map<string, StoredDraft>> => {
    const raw = await deps.storage.getValue().catch(() => null);
    const drafts = new Map<string, StoredDraft>();
    if (typeof raw !== 'object' || raw === null) return drafts;
    for (const [key, value] of Object.entries(raw)) {
      const parsed = StoredDraftSchema.safeParse(value);
      if (parsed.success && parsed.data.draft.session.match.id === key) drafts.set(key, parsed.data);
      else deps.report('warn', 'drafts.corrupt', 'a match draft could not be read: dropped');
    }
    return drafts;
  };

  /** Ends a match no tab will continue: saved as left, with its games already decided. */
  const finish = async (stored: StoredDraft) => {
    const event = finishSnapshot(stored.draft.session, new Date(stored.savedAt));
    if (event.type !== 'match-completed') return;
    const { chosen } = stored.draft;
    await deps
      .saveMatch(chosen ? { ...event.match, opponentArchetypeId: chosen } : event.match)
      .then(() => deps.report('info', 'drafts.finished', `games=${event.match.games.length}`))
      .catch(() =>
        deps.report('warn', 'drafts.finish-failed', 'a match left in progress could not be saved'),
      );
  };

  const sweep = async (drafts: Map<string, StoredDraft>, now: number) => {
    for (const [key, stored] of [...drafts]) {
      const age = now - stored.savedAt;
      if (age > OWN_DRAFT_TTL_MS || (stored.tabId === null && age > ADOPT_WITHIN_MS)) {
        drafts.delete(key);
        await finish(stored);
      }
    }
  };

  /** The tab's other drafts (another match it played before): left to the sweep, as closed ones. */
  const orphanOthers = (drafts: Map<string, StoredDraft>, tabId: number, keep: string) => {
    for (const [key, stored] of drafts) if (stored.tabId === tabId && key !== keep) stored.tabId = null;
  };

  return {
    /** The tab's match as it stands now. */
    save: (tabId: number, raw: unknown) =>
      run(async (drafts, now) => {
        const parsed = MatchDraftSchema.safeParse(raw);
        if (!parsed.success) return;
        const key = parsed.data.session.match.id;
        orphanOthers(drafts, tabId, key);
        drafts.set(key, { tabId, savedAt: now, draft: parsed.data });
      }),
    /** The tab's match was saved or discarded: nothing left to keep. */
    clear: (tabId: number) =>
      run(async (drafts) => {
        for (const [key, stored] of [...drafts]) if (stored.tabId === tabId) drafts.delete(key);
      }),
    /** The tab's own draft (a reload, an update), else the latest of a closed tab; null if none. */
    take: (tabId: number): Promise<TakenDraft | null> =>
      run(async (drafts, now) => {
        const latest = (tab: number | null) =>
          [...drafts].filter(([, s]) => s.tabId === tab).sort(([, a], [, b]) => b.savedAt - a.savedAt)[0];
        const own = latest(tabId);
        const found = own ?? latest(null);
        if (!found) return null;
        return {
          key: found[0],
          draft: found[1].draft,
          ageMs: Math.max(0, now - found[1].savedAt),
          own: !!own,
        };
      }),
    /**
     * The tab continues this draft's match: it is the tab's now. One tab only: false when another open
     * tab claimed it first (the client shows the match in every tab; one plays it), or it is gone.
     */
    claim: (tabId: number, key: string): Promise<boolean> =>
      run(async (drafts) => {
        const stored = drafts.get(key);
        if (!stored || (stored.tabId !== null && stored.tabId !== tabId)) return false;
        orphanOthers(drafts, tabId, key);
        stored.tabId = tabId;
        return true;
      }),
    /**
     * The tab plays another match than this draft's: that one is over, ended as left. Only a draft of
     * this tab or of a closed one: never one another open tab continues.
     */
    release: (tabId: number, key: string) =>
      run(async (drafts) => {
        const stored = drafts.get(key);
        if (!stored || (stored.tabId !== null && stored.tabId !== tabId)) return;
        drafts.delete(key);
        await finish(stored);
      }),
    /** The tab was closed: its match may be continued in another tab for a while. */
    orphanTab: (tabId: number) =>
      run(async (drafts) => {
        for (const stored of drafts.values()) if (stored.tabId === tabId) stored.tabId = null;
      }),
    /** A new browser session: no tab id of before means anything any more. */
    orphanAll: () =>
      run(async (drafts) => {
        for (const stored of drafts.values()) stored.tabId = null;
      }),
    /** Ends the drafts no tab took back in time (also done by every other call). */
    sweep: () => run(async () => undefined),
  };
};

export type MatchDrafts = ReturnType<typeof createMatchDrafts>;
