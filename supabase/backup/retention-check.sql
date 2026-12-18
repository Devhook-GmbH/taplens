-- GDPR retention watchdog (ADR-0057): one read-only statement, run nightly after the pg_cron purges
-- (03:23–04:17 UTC) by `backup.sh retention-check`. One row per check, `ok` false when:
--   · a purge job is missing, inactive, failed its last run or has not succeeded in the last 26 hours;
--   · rows past their retention window are still stored (1 day of tolerance over each window).
-- Counts only, never row contents. Keep jobs and windows in sync with the migrations that define them:
-- 20261209000000_admin_dashboard, 20261213010000_sideboard_events_retention,
-- 20261215000000_update_subscriptions, 20261217000000_ingest_quota.
with expected (jobname) as (
  values ('purge-resolved-bug-reports'), ('purge-expired-sideboard-events'),
         ('purge-update-subscription-requests'), ('purge-ingest-quota')
), jobs as (
  select e.jobname, j.active,
    (select d.status from cron.job_run_details d where d.jobid = j.jobid order by d.start_time desc limit 1) as last_status,
    (select max(d.end_time) from cron.job_run_details d where d.jobid = j.jobid and d.status = 'succeeded') as last_success
  from expected e left join cron.job j on j.jobname = e.jobname
), overdue (name, n) as (
  select 'sideboard_events past 12 months', count(*) from public.sideboard_events
    where iso_week < to_char(now() - interval '12 months' - interval '1 day', 'IYYY-"W"IW')
  union all
  select 'bug_reports resolved over 12 months ago', count(*) from public.bug_reports
    where status = 'resolved' and resolved_at < now() - interval '12 months' - interval '1 day'
  union all
  select 'update_subscription_requests unconfirmed over 30 days', count(*) from public.update_subscription_requests
    where confirmed_at is null and last_sent_at < now() - interval '31 days'
  union all
  select 'update_confirmation_sends over 1 day', count(*) from public.update_confirmation_sends
    where sent_at < now() - interval '2 days'
  union all
  select 'ingest_quota over 2 days', count(*) from public.ingest_quota
    where window_start < now() - interval '3 days'
)
select 'job ' || jobname as check_name,
  coalesce(active, false) and last_status = 'succeeded' and last_success > now() - interval '26 hours' as ok,
  case
    when active is null then 'not scheduled'
    when not active then 'inactive'
    else 'last run ' || coalesce(last_status, 'never') || ', last success '
      || coalesce(to_char(last_success at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"'), 'never')
  end as detail
from jobs
union all
select 'overdue ' || name, n = 0, n || ' row(s) past retention' from overdue
order by 1
