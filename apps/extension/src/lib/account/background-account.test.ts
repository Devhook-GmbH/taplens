import type { Deck, Match, SideboardGuide } from '@taplens/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TapLensDatabase } from '../db/database';
import { DexieDeckRepository } from '../db/deck-repository';
import { DexieGuideRepository } from '../db/guide-repository';
import { DexieMatchRepository } from '../db/match-repository';
import { accountSession, syncState } from '../settings';
import { wireAccount } from './background-account';

const handlers = new Map<string, (message: { data: unknown }) => unknown>();
vi.mock('../messaging', () => ({
  onMessage: (name: string, handler: (message: { data: unknown }) => unknown) => {
    handlers.set(name, handler);
    return () => handlers.delete(name);
  },
}));

const call = (name: string, data?: unknown) => handlers.get(name)?.({ data });

const USER = '00000000-0000-4000-8000-0000000000aa';
const deck: Deck = {
  id: '00000000-0000-4000-8000-0000000000d1',
  name: 'Mono-Red',
  format: 'pauper',
  mainboard: [{ name: 'Mountain', count: 20 }],
  sideboard: [],
  createdAt: '2026-12-14T10:00:00.000Z',
  updatedAt: '2026-12-14T10:00:00.000Z',
};
const match: Match = {
  id: '00000000-0000-4000-8000-0000000000e1',
  startedAt: '2026-12-14T10:00:00.000Z',
  format: 'pauper',
  games: [{ number: 1, onThePlay: true, opponentCardsSeen: [] }],
};
const guide: SideboardGuide = {
  id: '00000000-0000-4000-8000-0000000000f1',
  deckId: deck.id,
  opponentArchetypeId: 'pauper-burn',
  plan: { in: [], out: [] },
  notes: '',
  updatedAt: '2026-12-14T10:00:00.000Z',
};

const rows = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe('wireAccount (background composition of the optional account)', () => {
  beforeEach(async () => {
    handlers.clear();
    await accountSession.setValue(null);
    await syncState.setValue(null);
  });

  it('registers the account messages and syncs local changes into the repositories', async () => {
    const db = new TapLensDatabase(`test-${crypto.randomUUID()}`);
    const matches = new DexieMatchRepository(db);
    const decks = new DexieDeckRepository(db);
    const guides = new DexieGuideRepository(db);
    await decks.save(deck);
    await matches.save(match);

    const remote = { ...guide, notes: 'from another device' };
    const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (init?.method === 'POST') return new Response(null, { status: 201 });
      if (url.pathname.endsWith('synced_guides'))
        return rows([{ id: remote.id, payload: remote, deleted: false, updated_at: '2026-12-14T10:00:01Z' }]);
      if (url.pathname.endsWith('synced_matches'))
        return rows([{ id: match.id, payload: {}, deleted: true, updated_at: '2026-12-14T10:00:02Z' }]);
      return rows([]);
    });
    vi.stubGlobal('fetch', fetch);

    const changed = wireAccount({
      supabaseUrl: 'https://db.example.test',
      publishableKey: 'sb_publishable_test',
      matches,
      decks,
      guides,
      hasConsent: async () => true,
      syncDelayMs: 0,
    });
    expect([...handlers.keys()].sort()).toEqual([
      'account:delete',
      'account:request-code',
      'account:sign-out',
      'account:status',
      'account:sync',
      'account:verify',
    ]);
    expect(await call('account:status')).toEqual({ signedIn: false });
    expect(await call('account:sync')).toEqual({ status: 'signed-out' });
    expect(fetch).not.toHaveBeenCalled(); // signed out: no network at all

    await accountSession.setValue({
      accessToken: 'a',
      refreshToken: 'r',
      expiresAt: 4_000_000_000,
      userId: USER,
      email: 'player@example.test',
    });
    changed('decks', [deck.id]);
    await vi.waitFor(async () =>
      expect(await call('account:status')).toMatchObject({ pending: 0, lastSyncedAt: expect.any(String) }),
    );
    // First sync uploaded everything local, then applied the server's rows to IndexedDB.
    const pushed = fetch.mock.calls
      .filter(([, init]) => init?.method === 'POST')
      .map(([u]) => new URL(String(u)).pathname);
    expect(pushed).toEqual(['/rest/v1/synced_decks', '/rest/v1/synced_matches']);
    expect(await guides.get(remote.id)).toEqual(remote);
    expect(await matches.get(match.id)).toBeUndefined();
    expect(await decks.get(deck.id)).toEqual(deck);

    await call('account:sign-out');
    expect(await accountSession.getValue()).toBeNull();
    vi.unstubAllGlobals();
  });

  it('never pushes the device-only fields, and keeps them when the match comes back (ADR-0063)', async () => {
    const db = new TapLensDatabase(`test-${crypto.randomUUID()}`);
    const matches = new DexieMatchRepository(db);
    const local: Match = {
      ...match,
      endstepMatchId: '11111111-2222-4333-8444-555555555555',
      opponentKey: 'AbCdEfGhIjKlMnOpQrStUv',
      rating: { rating: 1500 },
    };
    await matches.save(local);
    const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (init?.method === 'POST') return new Response(null, { status: 201 });
      if (url.pathname.endsWith('synced_matches'))
        return rows([
          {
            id: match.id,
            payload: { ...match, note: 'from another device' },
            deleted: false,
            updated_at: '2026-12-14T10:00:02Z',
          },
        ]);
      return rows([]);
    });
    vi.stubGlobal('fetch', fetch);
    wireAccount({
      supabaseUrl: 'https://db.example.test',
      publishableKey: 'sb_publishable_test',
      matches,
      decks: new DexieDeckRepository(db),
      guides: new DexieGuideRepository(db),
      hasConsent: async () => true,
      syncDelayMs: 0,
    });
    await accountSession.setValue({
      accessToken: 'a',
      refreshToken: 'r',
      expiresAt: 4_000_000_000,
      userId: USER,
      email: 'player@example.test',
    });
    await call('account:sync');
    const bodies = fetch.mock.calls
      .filter(([, init]) => init?.method === 'POST')
      .map(([, init]) => String(init?.body));
    expect(bodies.length).toBeGreaterThan(0);
    for (const body of bodies) expect(body).not.toMatch(/endstepMatchId|opponentKey|AbCdEf|1111111|"rating"/);
    // Back from the sync: the other device's note, this device's own fields kept.
    expect(await matches.get(match.id)).toMatchObject({
      note: 'from another device',
      opponentKey: 'AbCdEfGhIjKlMnOpQrStUv',
      endstepMatchId: '11111111-2222-4333-8444-555555555555',
    });
    vi.unstubAllGlobals();
  });
});
