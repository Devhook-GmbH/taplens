-- ── Retention (privacy policy §5: anonymous sideboard statistics kept at most 12 months) ──────
-- The table holds no timestamp by design (privacy: ISO week only), so age is measured on iso_week:
-- a row goes once its week is more than 12 months old. 'YYYY-Www' strings sort chronologically.
create function public.purge_expired_sideboard_events()
returns integer
language sql
security definer
set search_path = ''
as $$
  with purged as (
    delete from public.sideboard_events
    where iso_week < to_char(now() - interval '12 months', 'IYYY-"W"IW')
    returning 1
  )
  select count(*)::integer from purged
$$;

revoke all on function public.purge_expired_sideboard_events() from public, anon, authenticated;

-- pg_cron is already enabled (20261209000000_admin_dashboard.sql). Daily, off-peak.
select cron.schedule(
  'purge-expired-sideboard-events', '41 3 * * *', 'select public.purge_expired_sideboard_events()'
);
