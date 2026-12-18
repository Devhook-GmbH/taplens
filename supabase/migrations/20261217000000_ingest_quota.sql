-- ── Abuse limits for the anonymous ingest endpoints (ADR-0044) ────────────────────────────────
-- telemetry-ingest and bug-report-ingest take no JWT and we store no IP, so there is no per-client
-- rate limit. What bounds abuse here: a GLOBAL hourly insert quota per table, enforced by the
-- database itself (every writer, the service role included, goes through these triggers), plus
-- size guards on the free-form columns.
-- Privacy: the quota table holds counts per table and hour, nothing else: no IP, no identifier, no
-- link to any row. Rows older than two days are purged daily.

create table public.ingest_quota (
  endpoint     text        not null check (endpoint in ('sideboard_events', 'bug_reports')),
  window_start timestamptz not null,
  units        integer     not null default 0 check (units >= 0),
  primary key (endpoint, window_start)
);

alter table public.ingest_quota enable row level security;
-- No policies: anon/authenticated can neither read nor write; only the trigger below touches it.
revoke all on table public.ingest_quota from anon, authenticated;

-- AFTER INSERT … FOR EACH STATEMENT: counts the statement's rows once (the transition table), adds
-- them to the current hour, and aborts the WHOLE statement when the hour's cap is exceeded. A refused
-- statement rolls its increment back with it, so the counter only ever counts accepted rows.
-- The upsert locks the hour's row: concurrent requests are serialized, a race cannot exceed the cap.
-- errcode PT429: PostgREST answers HTTP 429 and the functions map it to `rate_limited`.
-- TG_ARGV: [0] endpoint name, [1] cap per hour.
create function public.enforce_ingest_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_endpoint text    := tg_argv[0];
  v_cap      integer := tg_argv[1]::integer;
  v_rows     integer;
  v_units    integer;
begin
  select count(*) into v_rows from inserted_rows;
  if v_rows = 0 then
    return null;
  end if;
  insert into public.ingest_quota as q (endpoint, window_start, units)
  values (v_endpoint, date_trunc('hour', now()), v_rows)
  on conflict (endpoint, window_start) do update set units = q.units + excluded.units
  returning q.units into v_units;
  if v_units > v_cap then
    raise exception 'ingest quota exceeded' using errcode = 'PT429', hint = 'Retry in the next hour.';
  end if;
  return null;
end
$$;

revoke all on function public.enforce_ingest_quota() from public, anon, authenticated;

-- Caps: far above today's traffic, low enough that a flood cannot grow storage or the admins'
-- notification e-mails without bound. Changing a cap = a new migration.
--  • sideboard_events: 10 events per request (function limit), one event per game ≥ 2 of a match.
--  • bug_reports: each one e-mails the admins; a user sends at most a few.
create trigger sideboard_events_ingest_quota
  after insert on public.sideboard_events
  referencing new table as inserted_rows
  for each statement execute function public.enforce_ingest_quota('sideboard_events', '3000');

create trigger bug_reports_ingest_quota
  after insert on public.bug_reports
  referencing new table as inserted_rows
  for each statement execute function public.enforce_ingest_quota('bug_reports', '30');

-- Size guards mirroring the Zod contract (packages/shared/src/schemas/telemetry.ts): defence in depth
-- if a future writer skips the function's validation. NOT VALID = enforced for new rows without
-- re-checking the rows already stored (they all passed the same Zod contract). CASE, not AND:
-- Postgres does not promise AND's evaluation order, and jsonb_array_length raises on a non-array.
-- 32 KB is above anything the Zod contract can produce (30 entries × 200 UTF-16 units: 19.3 KB in
-- 3-byte UTF-8) and above the function's 8 K-character body cap: it never refuses a valid event.
alter table public.sideboard_events
  add constraint sideboard_events_format_length check (char_length(format) <= 40) not valid,
  add constraint sideboard_events_side_in_shape
    check (case when jsonb_typeof(side_in) = 'array'
                then jsonb_array_length(side_in) <= 30 and pg_column_size(side_in) <= 32768
                else false end) not valid,
  add constraint sideboard_events_side_out_shape
    check (case when jsonb_typeof(side_out) = 'array'
                then jsonb_array_length(side_out) <= 30 and pg_column_size(side_out) <= 32768
                else false end) not valid;

-- Retention of the counters: two days is enough to read yesterday's peak.
create function public.purge_ingest_quota()
returns integer
language sql
security definer
set search_path = ''
as $$
  with purged as (
    delete from public.ingest_quota where window_start < now() - interval '2 days' returning 1
  )
  select count(*)::integer from purged
$$;

revoke all on function public.purge_ingest_quota() from public, anon, authenticated;

-- pg_cron is already enabled (20261209000000_admin_dashboard.sql). Daily, off-peak.
select cron.schedule('purge-ingest-quota', '17 4 * * *', 'select public.purge_ingest_quota()');
