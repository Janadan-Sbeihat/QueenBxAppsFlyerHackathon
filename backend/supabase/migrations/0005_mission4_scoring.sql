-- Award Mission 4's Social Hub score once both rounds are complete.
-- Run after 0004_mission4_sessions.sql. Safe to run again.
-- This file does not change existing saved scores. Use the proposed
-- 0006 backfill only after review.

begin;

create or replace function public.complete_mission_4(p_player_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.mission_sessions%rowtype;
  v_mission public.mission_results%rowtype;
  v_total_score integer := 0;
  v_completed_ids integer[] := '{}'::integer[];
  v_scores jsonb := '{}'::jsonb;
begin
  if p_player_id is null then
    raise exception 'Player id is required' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.players where id = p_player_id
  ) then
    raise exception 'Player not found' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.mission_results
    where player_id = p_player_id and mission_id = 3 and completed
  ) then
    raise exception 'Complete Mission 3 before Mission 4' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_player_id::text || ':4')
  );

  select * into v_session
  from public.mission_sessions
  where player_id = p_player_id and mission_id = 4
  for update;

  if not found
     or not v_session.phone_resolved
     or not v_session.school_resolved
     or not v_session.completed
     or v_session.current_round <> 'done' then
    raise exception 'Finish both Social Hub rounds first' using errcode = '22023';
  end if;

  insert into public.mission_results (
    player_id, mission_id, completed, attempts, score, completed_at
  ) values (
    p_player_id, 4, true, 1, 200, now()
  )
  on conflict (player_id, mission_id) do update
    set completed = true,
        attempts = case
          when public.mission_results.completed then public.mission_results.attempts
          else greatest(public.mission_results.attempts, 0) + 1
        end,
        score = case
          when public.mission_results.score > 0 then public.mission_results.score
          else 200
        end,
        completed_at = coalesce(public.mission_results.completed_at, now());

  select * into v_mission
  from public.mission_results
  where player_id = p_player_id and mission_id = 4;

  select coalesce(sum(score), 0)::integer into v_total_score
  from public.mission_results where player_id = p_player_id and completed;
  select coalesce(array_agg(mission_id order by mission_id), '{}'::integer[])
    into v_completed_ids from public.mission_results
    where player_id = p_player_id and completed;
  select coalesce(jsonb_object_agg(mission_id::text, score), '{}'::jsonb)
    into v_scores from public.mission_results where player_id = p_player_id and completed;

  return jsonb_build_object(
    'mission_completed', v_mission.completed,
    'mission_score', v_mission.score,
    'total_score', v_total_score,
    'completed_mission_ids', v_completed_ids,
    'mission_scores', v_scores
  );
end;
$$;

revoke execute on function public.complete_mission_4(bigint)
  from public, anon, authenticated;
grant execute on function public.complete_mission_4(bigint)
  to service_role;

notify pgrst, 'reload schema';

commit;
