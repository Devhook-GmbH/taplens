import {
  DeckSchema,
  keepDeviceOnly,
  MatchSchema,
  SideboardGuideSchema,
  withoutDeviceOnly,
} from '@taplens/shared';
import type { DexieDeckRepository } from '../db/deck-repository';
import type { DexieGuideRepository } from '../db/guide-repository';
import type { MatchRepository } from '../db/match-repository';
import { onMessage } from '../messaging';
import { accountSession, syncState } from '../settings';
import { AccountService, type LocalStore } from './account-service';
import { SupabaseApi, type SyncKind } from './supabase-api';

export interface BackgroundAccountDeps {
  readonly supabaseUrl: string;
  readonly publishableKey: string;
  readonly matches: MatchRepository;
  readonly decks: DexieDeckRepository;
  readonly guides: DexieGuideRepository;
  /** Firefox data-collection consent for the account (true elsewhere). */
  readonly hasConsent: () => Promise<boolean>;
  /** Delay between a local change and the sync it triggers (coalesces bursts). */
  readonly syncDelayMs?: number;
}

/** Records local changes for the cloud sync; a no-op while the account feature is off. */
export type ChangeTracker = (kind: SyncKind, ids: readonly string[]) => void;

/**
 * Composition of the optional account (ADR-0017) in the background: the local-store adapter over
 * the Dexie repositories, the `account:*` messages and a debounced sync after local changes.
 * Wired only when the WXT_ACCOUNT_SYNC flag is on.
 */
export const wireAccount = (deps: BackgroundAccountDeps): ChangeTracker => {
  const local: LocalStore = {
    async ids(kind) {
      if (kind === 'matches') return (await deps.matches.list()).map((m) => m.id);
      if (kind === 'decks') return (await deps.decks.list()).map((d) => d.id);
      return (await deps.guides.listAll()).map((g) => g.id);
    },
    async get(kind, id) {
      // Device-only fields never leave this device (ADR-0063).
      if (kind === 'matches') {
        const match = await deps.matches.get(id);
        return match && withoutDeviceOnly(match);
      }
      if (kind === 'decks') return deps.decks.get(id);
      return deps.guides.get(id);
    },
    async put(kind, payload) {
      if (kind === 'matches') {
        const incoming = MatchSchema.parse(payload);
        await deps.matches.save(keepDeviceOnly(incoming, await deps.matches.get(incoming.id)));
      } else if (kind === 'decks') await deps.decks.save(DeckSchema.parse(payload));
      else await deps.guides.replace(SideboardGuideSchema.parse(payload));
    },
    async remove(kind, id) {
      if (kind === 'matches') await deps.matches.remove(id);
      else if (kind === 'decks') await deps.decks.remove(id);
      else await deps.guides.remove(id);
    },
  };

  const account = new AccountService({
    api: new SupabaseApi({ url: deps.supabaseUrl, publishableKey: deps.publishableKey }),
    local,
    session: accountSession,
    state: syncState,
    hasConsent: deps.hasConsent,
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  const scheduleSync = () => {
    clearTimeout(timer);
    // Signed out: sync() returns at once without any network call.
    timer = setTimeout(() => void account.sync(), deps.syncDelayMs ?? 3_000);
  };

  onMessage('account:status', () => account.status());
  onMessage('account:request-code', ({ data }) => account.requestCode(data));
  onMessage('account:verify', async ({ data }) => {
    const result = await account.verify(data.email, data.code);
    if (result === 'signed-in') void account.sync();
    return result;
  });
  onMessage('account:sync', () => account.sync());
  onMessage('account:sign-out', () => account.signOut());
  onMessage('account:delete', () => account.deleteAccount());

  return (kind, ids) => {
    void account.markDirty(kind, ids).then(scheduleSync, () => undefined);
  };
};
