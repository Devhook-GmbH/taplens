import * as z from 'zod/mini';
import {
  type ApiFailure,
  type Cursor,
  PAGE_SIZE,
  type Session,
  SessionSchema,
  type SupabaseApi,
  SYNC_KINDS,
  type SyncKind,
} from './supabase-api';

/**
 * Optional free account and cloud sync (Step 6, ADR-0017), in the background. Local-first: IndexedDB
 * stays the source of truth and everything works without an account; signing in only copies the
 * player's own matches, decks and guides to their account (owner-only RLS) and back.
 *
 * Sync = push the rows changed locally (everything, the first time), then pull the rows changed on
 * the server since the last cursor. A row with a local change not yet pushed is never overwritten by
 * the server (it is pushed next). Deletions travel as tombstones.
 */

/** Local storage the sync reads and writes (repositories behind it validate with the schemas). */
export interface LocalStore {
  ids(kind: SyncKind): Promise<string[]>;
  get(kind: SyncKind, id: string): Promise<unknown | undefined>;
  /** Stores a synced row; throws when the payload is not a valid row of that kind. */
  put(kind: SyncKind, payload: unknown): Promise<void>;
  remove(kind: SyncKind, id: string): Promise<void>;
}

/** A value kept in extension storage (chrome.storage.local in production). */
export interface Item {
  getValue(): Promise<unknown>;
  setValue(value: unknown): Promise<void>;
}

const CursorSchema = z.strictObject({ updatedAt: z.string().check(z.minLength(1)), id: z.uuid() });
const SyncStateSchema = z.strictObject({
  initialDone: z.boolean(),
  dirty: z.strictObject({ decks: z.array(z.uuid()), guides: z.array(z.uuid()), matches: z.array(z.uuid()) }),
  cursors: z.strictObject({
    decks: z.nullable(CursorSchema),
    guides: z.nullable(CursorSchema),
    matches: z.nullable(CursorSchema),
  }),
  lastSyncedAt: z.nullable(z.iso.datetime()),
});
type SyncState = z.infer<typeof SyncStateSchema>;

const freshState = (): SyncState => ({
  initialDone: false,
  dirty: { decks: [], guides: [], matches: [] },
  cursors: { decks: null, guides: null, matches: null },
  lastSyncedAt: null,
});

export type AccountStatus =
  | { readonly signedIn: false }
  | {
      readonly signedIn: true;
      readonly email: string;
      readonly lastSyncedAt: string | null;
      readonly pending: number;
    };

export type RequestCodeResult = 'sent' | 'invalid-email' | 'rate-limited' | 'no-consent' | 'failed';
export type VerifyResult = 'signed-in' | 'invalid-code' | 'no-consent' | 'failed';
export type SyncResult =
  | { readonly status: 'synced'; readonly at: string; readonly skipped: number }
  | { readonly status: 'signed-out' | 'no-consent' }
  | { readonly status: 'failed'; readonly reason: ApiFailure['reason'] };
export type DeleteResult = 'deleted' | 'signed-out' | 'failed';

export interface AccountServiceDeps {
  readonly api: SupabaseApi;
  readonly local: LocalStore;
  readonly session: Item;
  readonly state: Item;
  /** Firefox data-collection consent (true elsewhere); checked before any network call. */
  readonly hasConsent: () => Promise<boolean>;
  readonly now?: () => Date;
}

const EmailSchema = z.email().check(z.maxLength(254));
const CODE = /^\d{6}$/;
const BATCH = 100;
/** Refresh the access token this many seconds before it expires. */
const REFRESH_MARGIN_S = 60;

export class AccountService {
  private readonly now: () => Date;
  /** Serialises every read-modify-write of the sync state inside this service worker. */
  private queue: Promise<unknown> = Promise.resolve();
  private running: Promise<SyncResult> | null = null;

  constructor(private readonly deps: AccountServiceDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async status(): Promise<AccountStatus> {
    const session = await this.session();
    if (!session) return { signedIn: false };
    const state = await this.readState();
    const pending = SYNC_KINDS.reduce((n, kind) => n + state.dirty[kind].length, 0);
    return { signedIn: true, email: session.email, lastSyncedAt: state.lastSyncedAt, pending };
  }

  async requestCode(email: string): Promise<RequestCodeResult> {
    const parsed = EmailSchema.safeParse(email.trim());
    if (!parsed.success) return 'invalid-email';
    if (!(await this.consented())) return 'no-consent';
    const result = await this.deps.api.requestCode(parsed.data);
    if (result.ok) return 'sent';
    return result.httpStatus === 429 ? 'rate-limited' : 'failed';
  }

  async verify(email: string, code: string): Promise<VerifyResult> {
    const parsed = EmailSchema.safeParse(email.trim());
    if (!parsed.success || !CODE.test(code.trim())) return 'invalid-code';
    if (!(await this.consented())) return 'no-consent';
    const result = await this.deps.api.verifyCode(parsed.data, code.trim());
    if (!result.ok)
      return result.reason === 'http' && result.httpStatus !== undefined && result.httpStatus < 500
        ? 'invalid-code'
        : 'failed';
    // A new account (or another one) starts from a clean slate: first sync uploads everything local.
    await this.update(() => freshState());
    await this.deps.session.setValue(result.value);
    return 'signed-in';
  }

  /** Records local changes to push (any time: while signed out they wait for the first sync). */
  markDirty(kind: SyncKind, ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return Promise.resolve();
    return this.update((state) => ({
      ...state,
      dirty: { ...state.dirty, [kind]: [...new Set([...state.dirty[kind], ...ids])] },
    })).then(() => undefined);
  }

  /** One sync at a time: concurrent callers share the running one. */
  sync(): Promise<SyncResult> {
    if (!this.running) this.running = this.runSync().finally(() => (this.running = null));
    return this.running;
  }

  /** Signs out on this device; local data stays. The server session is revoked best-effort. */
  async signOut(): Promise<void> {
    const session = await this.session();
    if (session) await this.deps.api.signOut(session);
    await this.forget();
  }

  /** Deletes the account and every synced row (server-side cascade). Local data stays. */
  async deleteAccount(): Promise<DeleteResult> {
    const session = await this.freshSession();
    if (!session) return 'signed-out';
    const result = await this.deps.api.deleteAccount(session);
    if (!result.ok) return 'failed';
    await this.forget();
    return 'deleted';
  }

  private async runSync(): Promise<SyncResult> {
    if (!(await this.consented())) return { status: 'no-consent' };
    const session = await this.freshSession();
    if (!session) return { status: 'signed-out' };
    let skipped = 0;
    for (const kind of SYNC_KINDS) {
      const pushed = await this.push(session, kind);
      if (!pushed.ok) return { status: 'failed', reason: pushed.reason };
      const pulled = await this.pull(session, kind);
      if (!pulled.ok) return { status: 'failed', reason: pulled.reason };
      skipped += pulled.value;
    }
    const at = this.now().toISOString();
    await this.update((state) => ({ ...state, initialDone: true, lastSyncedAt: at }));
    return { status: 'synced', at, skipped };
  }

  private async push(session: Session, kind: SyncKind): Promise<{ ok: true } | ApiFailure> {
    const state = await this.readState();
    const ids = state.initialDone
      ? state.dirty[kind]
      : [...new Set([...(await this.deps.local.ids(kind)), ...state.dirty[kind]])];
    for (let i = 0; i < ids.length; i += BATCH) {
      const batch = ids.slice(i, i + BATCH);
      const rows = await Promise.all(
        batch.map(async (id) => {
          const payload = await this.deps.local.get(kind, id);
          return payload === undefined ? { id, payload: {}, deleted: true } : { id, payload, deleted: false };
        }),
      );
      const result = await this.deps.api.push(session, kind, rows);
      if (!result.ok) return result;
      // Only what was pushed leaves the dirty set: changes made meanwhile stay for the next sync.
      await this.update((s) => ({
        ...s,
        dirty: { ...s.dirty, [kind]: s.dirty[kind].filter((id) => !batch.includes(id)) },
      }));
    }
    return { ok: true };
  }

  /** Returns how many server rows were skipped as invalid. */
  private async pull(session: Session, kind: SyncKind): Promise<{ ok: true; value: number } | ApiFailure> {
    let skipped = 0;
    for (;;) {
      const state = await this.readState();
      const page = await this.deps.api.pull(session, kind, state.cursors[kind]);
      if (!page.ok) return page;
      const pending = new Set(state.dirty[kind]);
      for (const row of page.value) {
        if (pending.has(row.id)) continue; // local change wins: it is pushed next
        try {
          if (row.deleted) await this.deps.local.remove(kind, row.id);
          else await this.deps.local.put(kind, row.payload);
        } catch {
          skipped++; // a row this version cannot store (newer schema, corrupt): never fatal
        }
      }
      const last = page.value.at(-1);
      if (last) {
        const cursor: Cursor = { updatedAt: last.updatedAt, id: last.id };
        await this.update((s) => ({ ...s, cursors: { ...s.cursors, [kind]: cursor } }));
      }
      if (page.value.length < PAGE_SIZE) return { ok: true, value: skipped };
    }
  }

  /** The session, refreshed when close to expiry; null (and signed out) when it can't be. */
  private async freshSession(): Promise<Session | null> {
    const session = await this.session();
    if (!session) return null;
    if (session.expiresAt - REFRESH_MARGIN_S > this.now().getTime() / 1000) return session;
    const refreshed = await this.deps.api.refresh(session.refreshToken);
    if (refreshed.ok) {
      await this.deps.session.setValue(refreshed.value);
      return refreshed.value;
    }
    // A rejected refresh token means the session is over (revoked, account deleted elsewhere).
    if (refreshed.reason === 'http' && refreshed.httpStatus !== undefined && refreshed.httpStatus < 500)
      await this.forget();
    return null;
  }

  private async session(): Promise<Session | null> {
    const parsed = SessionSchema.safeParse(await this.deps.session.getValue().catch(() => null));
    return parsed.success ? parsed.data : null;
  }

  private async forget(): Promise<void> {
    await this.deps.session.setValue(null);
    await this.update(() => freshState());
  }

  private async consented(): Promise<boolean> {
    try {
      return (await this.deps.hasConsent()) === true;
    } catch {
      return false;
    }
  }

  private async readState(): Promise<SyncState> {
    await this.queue;
    return this.parseState(await this.deps.state.getValue().catch(() => null));
  }

  private parseState(value: unknown): SyncState {
    const parsed = SyncStateSchema.safeParse(value);
    // Unreadable bookkeeping is not data loss: a fresh state re-uploads everything (idempotent).
    return parsed.success ? parsed.data : freshState();
  }

  private update(change: (state: SyncState) => SyncState): Promise<SyncState> {
    const next = this.queue.then(async () => {
      const state = change(this.parseState(await this.deps.state.getValue().catch(() => null)));
      await this.deps.state.setValue(state);
      return state;
    });
    this.queue = next.catch(() => undefined);
    return next;
  }
}
