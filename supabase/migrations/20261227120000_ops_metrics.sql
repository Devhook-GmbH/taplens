-- ── Read-only metrics snapshot for an external Prometheus-compatible scraper (ADR-0065) ──────────
-- The `metrics` Edge Function serves this table in the Prometheus text format, behind a dedicated
-- bearer token. pg_cron recomputes it every 5 minutes, so a scrape is one indexed read and never a
-- heavy query on the product tables.
-- Privacy: aggregates only. Counts of accounts, synced items, telemetry games, open bug reports and
-- confirmed update subscriptions, plus job timestamps. No identifier, address, name, IP or payload
-- leaves the database, and no row points to one person. The function renders only the families and
-- labels listed in packages/shared/src/metrics/catalogue.ts.

create table public.ops_metric_values (
  metric       text             not null check (metric ~ '^[a-zA-Z_][a-zA-Z0-9_]*$' and char_length(metric) <= 100),
  labels       jsonb            not null default '{}'::jsonb
                                check (jsonb_typeof(labels) = 'object' and pg_column_size(labels) <= 1024),
  value        double precision not null,
  refreshed_at timestamptz      not null default now(),
  primary key (metric, labels)
);

alter table public.ops_metric_values enable row level security;
-- No policies: anon/authenticated can neither read nor write. The function reads it with the service
-- role; only refresh_ops_metrics() below writes it.
revoke all on table public.ops_metric_values from anon, authenticated;

-- Recomputes the whole snapshot in one transaction (readers see the old or the new one, never half).
-- Definitions:
--  • business_users: accounts not deleted (same as the admin overview's accounts.total);
--  • business_users_active{window}: accounts that synced matches, decks or guides in the window;
--  • business_value{name,unit}: the product indicators documented in docs/metrics-endpoint.md;
--  • job_last_success_timestamp_seconds{job}: last successful run of every pg_cron job;
--  • business_last_refresh_timestamp_seconds: when this snapshot was computed.
-- It also prunes its own run history (one row every 5 minutes in cron.job_run_details).
create function public.refresh_ops_metrics()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows integer;
begin
  -- `where true`: an explicit full-table delete (safeupdate-friendly).
  delete from public.ops_metric_values where true;

  insert into public.ops_metric_values (metric, labels, value)
  select 'business_users', '{}'::jsonb, count(*)
  from auth.users u
  where u.deleted_at is null

  union all
  select 'business_users_active', jsonb_build_object('window', w.name), count(distinct s.user_id)
  from (values ('1d', interval '1 day'), ('7d', interval '7 days'), ('30d', interval '30 days')) as w (name, span)
  left join (
    select m.user_id, m.updated_at from public.synced_matches m
    union all
    select d.user_id, d.updated_at from public.synced_decks d
    union all
    select g.user_id, g.updated_at from public.synced_guides g
  ) s on s.updated_at > now() - w.span
  group by w.name

  union all
  select 'business_value', jsonb_build_object('name', v.name, 'unit', 'count'), v.value
  from (values
    ('accounts_signed_in_7d',
      (select count(*) from auth.users u
       where u.deleted_at is null and u.last_sign_in_at > now() - interval '7 days')),
    ('accounts_signed_in_30d',
      (select count(*) from auth.users u
       where u.deleted_at is null and u.last_sign_in_at > now() - interval '30 days')),
    ('accounts_created_1d',
      (select count(*) from auth.users u where u.created_at > now() - interval '1 day')),
    ('accounts_created_7d',
      (select count(*) from auth.users u where u.created_at > now() - interval '7 days')),
    ('synced_matches', (select count(*) from public.synced_matches)),
    ('synced_decks', (select count(*) from public.synced_decks d where not d.deleted)),
    ('synced_guides', (select count(*) from public.synced_guides g where not g.deleted)),
    ('telemetry_games', (select count(*) from public.sideboard_events)),
    ('telemetry_games_current_week',
      (select count(*) from public.sideboard_events e
       where e.iso_week = to_char(now() at time zone 'utc', 'IYYY-"W"IW'))),
    ('bug_reports_open', (select count(*) from public.bug_reports b where b.status = 'open')),
    ('update_subscriptions_confirmed',
      (select count(*) from public.update_subscription_requests r where r.confirmed_at is not null)),
    ('ingest_quota_sideboard_events_current_hour',
      (select coalesce(sum(q.units), 0) from public.ingest_quota q
       where q.endpoint = 'sideboard_events' and q.window_start = date_trunc('hour', now()))),
    ('ingest_quota_bug_reports_current_hour',
      (select coalesce(sum(q.units), 0) from public.ingest_quota q
       where q.endpoint = 'bug_reports' and q.window_start = date_trunc('hour', now())))
  ) as v (name, value)

  union all
  select 'job_last_success_timestamp_seconds', jsonb_build_object('job', j.jobname), extract(epoch from r.last_end)
  from cron.job j
  cross join lateral (
    select max(d.end_time) as last_end
    from cron.job_run_details d
    where d.jobid = j.jobid and d.status = 'succeeded'
  ) r
  where j.jobname is not null and r.last_end is not null

  union all
  select 'business_last_refresh_timestamp_seconds', '{}'::jsonb, extract(epoch from now());

  get diagnostics v_rows = row_count;

  delete from cron.job_run_details d
  using cron.job j
  where d.jobid = j.jobid and j.jobname = 'refresh-ops-metrics' and d.end_time < now() - interval '7 days';

  return v_rows;
end
$$;

revoke all on function public.refresh_ops_metrics() from public, anon, authenticated;

-- pg_cron is already enabled (20261209000000_admin_dashboard.sql). Every 5 minutes.
select cron.schedule('refresh-ops-metrics', '*/5 * * * *', 'select public.refresh_ops_metrics()');

-- First snapshot right away, so the endpoint has data before the first scheduled run.
select public.refresh_ops_metrics();
