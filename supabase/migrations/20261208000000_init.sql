-- TapLens initial schema. Privacy model: see docs/privacy-by-design.md.
-- Every table has RLS enabled; anonymous telemetry is write-only through the Edge Function.

create extension if not exists pgcrypto;

-- ── Anonymous sideboard telemetry ────────────────────────────────────────────────────────────
-- Deliberately NO user_id, NO ip, NO precise timestamp (ISO week only).
create table public.sideboard_events (
  id                    bigint generated always as identity primary key,
  schema_version        smallint    not null check (schema_version = 1),
  iso_week              text        not null check (iso_week ~ '^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$'),
  format                text        not null,
  player_archetype_id   text        not null check (length(player_archetype_id) <= 80),
  opponent_archetype_id text        not null check (length(opponent_archetype_id) <= 80),
  game_number           smallint    not null check (game_number between 2 and 5),
  on_the_play           boolean     not null,
  side_in               jsonb       not null,
  side_out              jsonb       not null,
  result                text        not null check (result in ('win', 'loss', 'draw'))
);

create index sideboard_events_matchup_idx
  on public.sideboard_events (format, player_archetype_id, opponent_archetype_id, game_number);

alter table public.sideboard_events enable row level security;
-- No policies: anon/authenticated roles can neither read nor write. Only the service role
-- (Edge Function) inserts; aggregated recommendations are exposed via a security-definer view later.

-- ── Pro entitlements ─────────────────────────────────────────────────────────────────────────
create type public.plan as enum ('free', 'pro_monthly', 'pro_lifetime');

create table public.entitlements (
  user_id            uuid primary key references auth.users (id) on delete cascade,
  plan               public.plan not null default 'free',
  stripe_customer_id text unique,
  current_period_end timestamptz,
  updated_at         timestamptz not null default now()
);

alter table public.entitlements enable row level security;

create policy "users read their own entitlement"
  on public.entitlements for select to authenticated
  using ((select auth.uid()) = user_id);
-- Writes only from the Stripe webhook (service role).

-- ── Pro cloud sync (end-user data, owned rows only) ──────────────────────────────────────────
create table public.synced_matches (
  id         uuid primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  payload    jsonb not null,
  updated_at timestamptz not null default now()
);

create index synced_matches_user_idx on public.synced_matches (user_id, updated_at desc);

alter table public.synced_matches enable row level security;

create policy "users manage their own synced matches"
  on public.synced_matches for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
