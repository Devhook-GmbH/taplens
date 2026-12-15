-- ── Release-update e-mails, double opt-in (ADR-0027) ───────────────────────────────────────────
-- The `updates` Edge Function sends a confirmation e-mail; the address joins the Resend segment only
-- after its owner confirms. Here: abuse limits and the pseudonymous proof of consent.
-- Privacy: NO e-mail address and NO IP address is stored. Rows are keyed by an HMAC of the
-- normalized address whose key is generated below, inside the database: never in code, CI or logs.
-- Limits (contract: packages/shared/src/updates/contract.ts, UPDATES_LIMITS) are passed by the caller.

-- One row, one random key. Rotating it would orphan the consent records: never rotate in place.
create table public.update_hash_key (
  singleton boolean primary key default true check (singleton),
  key       bytea   not null
);
insert into public.update_hash_key (key) values (extensions.gen_random_bytes(32));

-- Per address: rate limits and, once confirmed, the proof of consent (when, not who).
create table public.update_subscription_requests (
  email_hash        text        primary key check (email_hash ~ '^[0-9a-f]{64}$'),
  last_sent_at      timestamptz,
  window_started_at timestamptz,
  sent_in_window    smallint    not null default 0 check (sent_in_window >= 0),
  confirmed_at      timestamptz
);

-- Global limit: one row per confirmation e-mail, no identifier at all. Purged after a day.
create table public.update_confirmation_sends (
  id      bigint      generated always as identity primary key,
  sent_at timestamptz not null default now()
);
create index update_confirmation_sends_sent_at_idx on public.update_confirmation_sends (sent_at);

alter table public.update_hash_key enable row level security;
alter table public.update_subscription_requests enable row level security;
alter table public.update_confirmation_sends enable row level security;
-- No policies: anon/authenticated can neither read nor write; only the functions below touch them.
revoke all on table public.update_hash_key, public.update_subscription_requests,
  public.update_confirmation_sends from anon, authenticated;

create function public.update_email_hash(p_email text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select encode(
    extensions.hmac(convert_to(lower(btrim(p_email)), 'UTF8'), (select key from public.update_hash_key), 'sha256'),
    'hex'
  )
$$;

-- Reserves one confirmation e-mail: 'ok', 'cooldown' (this address, too soon or too often) or
-- 'busy' (global hourly cap). Serialized by a transaction-scoped advisory lock: no race between
-- concurrent requests can exceed a limit.
create function public.claim_update_confirmation(
  p_email            text,
  p_cooldown_minutes integer,
  p_per_day          integer,
  p_global_per_hour  integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text := public.update_email_hash(p_email);
  v_row  public.update_subscription_requests%rowtype;
  v_fresh_window boolean;
begin
  perform pg_advisory_xact_lock(hashtext('public.claim_update_confirmation'));

  if (select count(*) from public.update_confirmation_sends where sent_at > now() - interval '1 hour')
       >= p_global_per_hour then
    return 'busy';
  end if;

  select * into v_row from public.update_subscription_requests where email_hash = v_hash for update;
  if found then
    if v_row.last_sent_at > now() - make_interval(mins => p_cooldown_minutes) then
      return 'cooldown';
    end if;
    v_fresh_window := v_row.window_started_at is null or v_row.window_started_at <= now() - interval '24 hours';
    if not v_fresh_window and v_row.sent_in_window >= p_per_day then
      return 'cooldown';
    end if;
    update public.update_subscription_requests
       set last_sent_at      = now(),
           window_started_at = case when v_fresh_window then now() else v_row.window_started_at end,
           sent_in_window    = case when v_fresh_window then 1 else v_row.sent_in_window + 1 end
     where email_hash = v_hash;
  else
    insert into public.update_subscription_requests (email_hash, last_sent_at, window_started_at, sent_in_window)
    values (v_hash, now(), now(), 1);
  end if;

  insert into public.update_confirmation_sends default values;
  return 'ok';
end
$$;

-- Proof of consent (GDPR Art. 7(1)): the keyed hash and the confirmation time.
create function public.record_update_consent(p_email text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.update_subscription_requests (email_hash, confirmed_at)
  values (public.update_email_hash(p_email), now())
  on conflict (email_hash) do update set confirmed_at = excluded.confirmed_at
$$;

-- Retention (privacy policy): unconfirmed requests 30 days after the last e-mail, send log 1 day.
create function public.purge_update_subscription_requests()
returns integer
language sql
security definer
set search_path = ''
as $$
  with requests as (
    delete from public.update_subscription_requests
    where confirmed_at is null and (last_sent_at is null or last_sent_at < now() - interval '30 days')
    returning 1
  ), sends as (
    delete from public.update_confirmation_sends where sent_at < now() - interval '1 day' returning 1
  )
  select ((select count(*) from requests) + (select count(*) from sends))::integer
$$;

revoke all on function public.update_email_hash(text) from public, anon, authenticated;
revoke all on function public.claim_update_confirmation(text, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.record_update_consent(text) from public, anon, authenticated;
revoke all on function public.purge_update_subscription_requests() from public, anon, authenticated;
grant execute on function public.claim_update_confirmation(text, integer, integer, integer) to service_role;
grant execute on function public.record_update_consent(text) to service_role;

-- pg_cron is already enabled (20261209000000_admin_dashboard.sql). Daily, off-peak.
select cron.schedule(
  'purge-update-subscription-requests', '53 3 * * *', 'select public.purge_update_subscription_requests()'
);
