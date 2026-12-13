-- TapLens is entirely free (product decision, 2026-12-13): there are no paid plans, so the Pro
-- entitlements model goes away. The admin overview stops reporting plans; everything else is
-- unchanged (same signature, security definer, grants carried over by `create or replace`).

create or replace function public.admin_overview(weeks integer default 8, top_n integer default 10)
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

-- Created for the Stripe webhook that never shipped: no rows to migrate.
drop table public.entitlements;
drop type public.plan;
