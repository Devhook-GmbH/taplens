-- ── Optional free account: owner-only cloud sync (ADR-0013, ADR-0017) ─────────────────────────
-- Matches, decks and sideboard guides of a signed-in user, mirrored from the extension's local
-- IndexedDB (the local copy stays the source of truth: TapLens works fully without an account).
-- Nothing writes here until the ENABLE_ACCOUNT_SYNC flag ships the client. Every row is readable
-- and writable only by its owner (RLS); the admin dashboard sees counts only, never payloads.
--
-- Sync contract (client in apps/extension):
--  - primary key (user_id, id): a client-generated id can never collide with, or block, another
--    user's row; upsert with on conflict (user_id, id).
--  - updated_at is set by the server (trigger, clock_timestamp()); clients never send it. Pull with
--    the keyset (updated_at, id) > (cursor_ts, cursor_id) order by updated_at, id.
--  - deleted = true is a tombstone (payload may be '{}'), so deletions reach the other devices.
--  - payload is the client's Zod-validated JSON object, carrying its own id.

-- Shared trigger: server-side modification time (monotonic per row, independent of client clocks).
create function public.sync_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end
$$;

revoke all on function public.sync_touch_updated_at() from public, anon, authenticated;

-- ── synced_matches (created in 20261208000000_init.sql, never written so far) ──────────────────
-- `not valid` constraints: enforced on every new write without scanning rows written before.
alter table public.synced_matches
  drop constraint synced_matches_pkey,
  add primary key (user_id, id),
  alter column user_id set default auth.uid(),
  add column deleted boolean not null default false,
  add constraint synced_matches_payload_check check (
    deleted
    or (
      jsonb_typeof(payload) = 'object'
      and pg_column_size(payload) <= 65536
      and payload ->> 'id' = id::text
    )
  ) not valid;

drop index public.synced_matches_user_idx;
create index synced_matches_user_cursor_idx on public.synced_matches (user_id, updated_at, id);

create trigger synced_matches_touch
  before insert or update on public.synced_matches
  for each row execute function public.sync_touch_updated_at();

-- ── synced_decks ───────────────────────────────────────────────────────────────────────────────
create table public.synced_decks (
  id         uuid not null,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  payload    jsonb not null,
  deleted    boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  -- A deck holds at most 250 cards (DeckSchema): 256 KB leaves room for names and metadata.
  constraint synced_decks_payload_check check (
    deleted
    or (
      jsonb_typeof(payload) = 'object'
      and pg_column_size(payload) <= 262144
      and payload ->> 'id' = id::text
    )
  )
);

create index synced_decks_user_cursor_idx on public.synced_decks (user_id, updated_at, id);

create trigger synced_decks_touch
  before insert or update on public.synced_decks
  for each row execute function public.sync_touch_updated_at();

-- ── synced_guides ──────────────────────────────────────────────────────────────────────────────
create table public.synced_guides (
  id         uuid not null,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  payload    jsonb not null,
  deleted    boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  constraint synced_guides_payload_check check (
    deleted
    or (
      jsonb_typeof(payload) = 'object'
      and pg_column_size(payload) <= 65536
      and payload ->> 'id' = id::text
    )
  )
);

create index synced_guides_user_cursor_idx on public.synced_guides (user_id, updated_at, id);

create trigger synced_guides_touch
  before insert or update on public.synced_guides
  for each row execute function public.sync_touch_updated_at();

-- ── Owner-only access ──────────────────────────────────────────────────────────────────────────
-- Anonymous visitors get nothing; signed-in users get row access filtered by RLS to their own rows.
alter table public.synced_decks enable row level security;
alter table public.synced_guides enable row level security;

create policy "users manage their own synced decks"
  on public.synced_decks for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "users manage their own synced guides"
  on public.synced_guides for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.synced_matches, public.synced_decks, public.synced_guides from anon;
revoke all on public.synced_matches, public.synced_decks, public.synced_guides from authenticated;
grant select, insert, delete
  on public.synced_matches, public.synced_decks, public.synced_guides to authenticated;
-- Column-level UPDATE only (a column REVOKE would not narrow a table-level grant): ownership and
-- modification time are not the client's to change. `id` is listed because a PostgREST upsert
-- (on conflict do update) sets every column of the request body; the trigger still owns updated_at.
grant update (id, payload, deleted)
  on public.synced_matches, public.synced_decks, public.synced_guides to authenticated;

-- ── Right to erasure (GDPR art. 17, privacy policy: "until you delete your account") ───────────
-- Deletes the caller's account; on delete cascade removes every synced row. Sessions and
-- identities go with auth.users. The local data on the user's devices is untouched.
create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  delete from auth.users where id = caller;
end
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
