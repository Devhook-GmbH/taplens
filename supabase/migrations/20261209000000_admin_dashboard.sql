-- Admin dashboard + bug-report inbox. Privacy model: docs/privacy-by-design.md, ADR-0007.
--
-- Admin access needs BOTH (defence in depth):
--   1. the `admin-api` Edge Function: verified Supabase Auth JWT + e-mail in the ADMIN_EMAILS secret;
--   2. this database: `app_metadata.role = 'admin'` on the caller's JWT, checked by RLS policies and
--      by the security-definer aggregate below. app_metadata is writable only with the service role.
-- The function queries with the caller's JWT (never the service role), so both layers always apply.

-- ── Admin role ───────────────────────────────────────────────────────────────────────────────
create function public.is_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin', false)
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- ── Bug reports ──────────────────────────────────────────────────────────────────────────────
-- Sent by users on their own initiative (privacy policy §2). Content = allow-listed diagnostic
-- snapshot + optional free text, both redacted on device and again by the ingest function.
-- Deliberately NO user_id, NO ip, NO user agent string.
create type public.bug_report_status as enum ('open', 'resolved');

create table public.bug_reports (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  status      public.bug_report_status not null default 'open',
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null,
  snapshot    jsonb not null check (jsonb_typeof(snapshot) = 'object' and pg_column_size(snapshot) <= 131072),
  description text check (char_length(description) <= 1000),
  constraint bug_reports_resolution_consistent check ((status = 'resolved') = (resolved_at is not null))
);

create index bug_reports_status_created_idx on public.bug_reports (status, created_at desc);

alter table public.bug_reports enable row level security;

-- No insert policy: reports arrive only through the bug-report-ingest Edge Function (service role).
create policy "admins read bug reports"
  on public.bug_reports for select to authenticated
  using ((select public.is_admin()));

create policy "admins triage bug reports"
  on public.bug_reports for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- Column privileges: the snapshot is immutable evidence; admins may change the triage status only.
revoke all on public.bug_reports from anon, authenticated;
grant select on public.bug_reports to authenticated;
grant update (status) on public.bug_reports to authenticated;

-- Resolution metadata is stamped by the server: clients cannot forge who/when.
create function public.stamp_bug_report_resolution()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'resolved' and old.status is distinct from 'resolved' then
    new.resolved_at := now();
    new.resolved_by := auth.uid();
  elsif new.status = 'open' then
    new.resolved_at := null;
    new.resolved_by := null;
  end if;
  return new;
end
$$;

create trigger bug_reports_stamp_resolution
  before update on public.bug_reports
  for each row execute function public.stamp_bug_report_resolution();

-- ── Dashboard aggregates ─────────────────────────────────────────────────────────────────────
-- Counts only: no e-mail, no synced match payload, no telemetry row leaves the database.
-- security definer is required to count auth.users; the role check below is the first statement.
create function public.admin_overview(weeks integer default 8, top_n integer default 10)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin role required' using errcode = '42501';
  end if;
  weeks := least(greatest(weeks, 1), 53);
  top_n := least(greatest(top_n, 1), 50);

  return jsonb_build_object(
    'generatedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'accounts', (
      select jsonb_build_object(
        'total', count(*),
        'active7d', count(*) filter (where u.last_sign_in_at > now() - interval '7 days'),
        'active30d', count(*) filter (where u.last_sign_in_at > now() - interval '30 days'))
      from auth.users u
      where u.deleted_at is null
    ),
    'matches', jsonb_build_object(
      'telemetryGames', (select count(*) from public.sideboard_events),
      'syncedMatches', (select count(*) from public.synced_matches)
    ),
    'plans', (
      select jsonb_build_object(
        'free', count(*) filter (where e.plan = 'free'),
        'proMonthly', count(*) filter (where e.plan = 'pro_monthly'),
        'proLifetime', count(*) filter (where e.plan = 'pro_lifetime'),
        'activePro', count(*) filter (
          where e.plan = 'pro_lifetime' or (e.plan = 'pro_monthly' and e.current_period_end > now())))
      from public.entitlements e
    ),
    'archetypes', coalesce((
      select jsonb_agg(jsonb_build_object('archetypeId', a.archetype_id, 'games', a.games, 'wins', a.wins)
                       order by a.games desc, a.archetype_id)
      from (
        select s.opponent_archetype_id as archetype_id,
               count(*) as games,
               count(*) filter (where s.result = 'win') as wins
        from public.sideboard_events s
        group by s.opponent_archetype_id
        order by games desc, archetype_id
        limit top_n
      ) a
    ), '[]'::jsonb),
    'sideboardWeeks', coalesce((
      select jsonb_agg(jsonb_build_object('isoWeek', w.iso_week, 'events', w.events) order by w.iso_week)
      from (
        select s.iso_week, count(*) as events
        from public.sideboard_events s
        group by s.iso_week
        order by s.iso_week desc
        limit weeks
      ) w
    ), '[]'::jsonb),
    'topSideInCards', coalesce((
      select jsonb_agg(jsonb_build_object('name', c.name, 'copies', c.copies) order by c.copies desc, c.name)
      from (
        select card ->> 'name' as name, sum((card ->> 'count')::integer) as copies
        from public.sideboard_events s, jsonb_array_elements(s.side_in) as card
        where jsonb_typeof(s.side_in) = 'array' and card ? 'name' and card ? 'count'
        group by card ->> 'name'
        order by copies desc, name
        limit top_n
      ) c
    ), '[]'::jsonb),
    'bugReports', (
      select jsonb_build_object(
        'open', count(*) filter (where b.status = 'open'),
        'resolved', count(*) filter (where b.status = 'resolved'))
      from public.bug_reports b
    )
  );
end
$$;

revoke all on function public.admin_overview(integer, integer) from public, anon;
grant execute on function public.admin_overview(integer, integer) to authenticated;

-- ── Retention (privacy policy §5: bug reports deleted within 12 months of closure) ───────────
create function public.purge_resolved_bug_reports()
returns integer
language sql
security definer
set search_path = ''
as $$
  with purged as (
    delete from public.bug_reports
    where status = 'resolved' and resolved_at < now() - interval '12 months'
    returning 1
  )
  select count(*)::integer from purged
$$;

revoke all on function public.purge_resolved_bug_reports() from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('purge-resolved-bug-reports', '23 3 * * *', 'select public.purge_resolved_bug_reports()');
