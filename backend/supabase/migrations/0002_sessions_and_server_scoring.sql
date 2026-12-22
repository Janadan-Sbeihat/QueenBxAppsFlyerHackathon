-- Add anonymous bearer sessions and server-owned mission score details.
-- Run after schema.sql on existing projects. All changes are additive.

alter table public.mission_results
  add column if not exists score integer not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.mission_results'::regclass
      and conname = 'mission_results_score_nonnegative'
  ) then
    alter table public.mission_results
      add constraint mission_results_score_nonnegative check (score >= 0);
  end if;
end;
$$;

create table if not exists public.player_sessions (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  player_id bigint not null references public.players(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists player_sessions_player_id_idx on public.player_sessions(player_id);
alter table public.player_sessions enable row level security;
grant select, insert, update, delete on public.player_sessions to service_role;

create table if not exists public.mission_stage_results (
  player_id bigint not null references public.players(id) on delete cascade,
  mission_id integer not null check (mission_id in (1, 2, 3, 5)),
  stage_key text not null,
  attempts integer not null default 0 check (attempts >= 0),
  completed boolean not null default false,
  score integer not null default 0 check (score >= 0),
  updated_at timestamptz not null default now(),
  primary key (player_id, mission_id, stage_key),
  check (
    (mission_id = 1 and stage_key = 'identity') or
    (mission_id = 2 and stage_key in ('detective', 'build', 'secure')) or
    (mission_id = 3 and stage_key in ('inspect', 'decision')) or
    (mission_id = 5 and stage_key = 'decision')
  )
);
alter table public.mission_stage_results enable row level security;
grant select, insert, update, delete on public.mission_stage_results to service_role;

create or replace function public.record_mission_stage_attempt(
  p_player_id bigint,
  p_mission_id integer,
  p_stage_key text,
  p_correct boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stage public.mission_stage_results%rowtype;
  v_mission public.mission_results%rowtype;
  v_previous_attempts integer := 0;
  v_attempts integer;
  v_stage_score integer := 0;
  v_mission_completed boolean := false;
  v_result_correct boolean := false;
  v_total_score integer := 0;
  v_completed_ids integer[] := '{}'::integer[];
  v_scores jsonb := '{}'::jsonb;
begin
  if p_mission_id not in (1, 2, 3, 5) then
    raise exception 'Mission is not available' using errcode = '22023';
  end if;
  if not (
    (p_mission_id = 1 and p_stage_key = 'identity') or
    (p_mission_id = 2 and p_stage_key in ('detective', 'build', 'secure')) or
    (p_mission_id = 3 and p_stage_key in ('inspect', 'decision')) or
    (p_mission_id = 5 and p_stage_key = 'decision')
  ) then
    raise exception 'Mission stage is not available' using errcode = '22023';
  end if;

  if (p_mission_id = 2 and not exists (
        select 1 from public.mission_results
        where player_id = p_player_id and mission_id = 1 and completed
      )) or
     (p_mission_id = 3 and not exists (
        select 1 from public.mission_results
        where player_id = p_player_id and mission_id = 1 and completed
      )) or
     (p_mission_id = 3 and not exists (
        select 1 from public.mission_results
        where player_id = p_player_id and mission_id = 2 and completed
      )) or
     (p_mission_id = 5 and not exists (
        select 1 from public.mission_results
        where player_id = p_player_id and mission_id in (1, 2, 3) and completed
        group by player_id having count(*) = 3
      )) or
     (p_mission_id = 2 and p_stage_key = 'build' and not exists (
        select 1 from public.mission_stage_results
        where player_id = p_player_id and mission_id = 2 and stage_key = 'detective' and completed
      )) or
     (p_mission_id = 2 and p_stage_key = 'secure' and not exists (
        select 1 from public.mission_stage_results
        where player_id = p_player_id and mission_id = 2 and stage_key = 'build' and completed
      )) or
     (p_mission_id = 3 and p_stage_key = 'decision' and not exists (
        select 1 from public.mission_stage_results
        where player_id = p_player_id and mission_id = 3 and stage_key = 'inspect' and completed
      )) then
    raise exception 'Complete the previous mission stage first' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_player_id::text || ':' || p_mission_id::text));
  select * into v_stage
  from public.mission_stage_results
  where player_id = p_player_id and mission_id = p_mission_id and stage_key = p_stage_key
  for update;

  if found and v_stage.completed then
    v_attempts := v_stage.attempts;
    v_stage_score := v_stage.score;
    v_result_correct := true;
  else
    if found then
      v_previous_attempts := v_stage.attempts;
      v_attempts := v_stage.attempts + 1;
    else
      v_attempts := 1;
    end if;
    if p_correct and p_mission_id in (1, 2) then
      v_stage_score := greatest(55, 100 - 15 * v_previous_attempts);
    end if;
    v_result_correct := p_correct;

    insert into public.mission_stage_results (
      player_id, mission_id, stage_key, attempts, completed, score, updated_at
    ) values (
      p_player_id, p_mission_id, p_stage_key, v_attempts, p_correct, v_stage_score, now()
    )
    on conflict (player_id, mission_id, stage_key) do update
      set attempts = excluded.attempts,
          completed = excluded.completed,
          score = excluded.score,
          updated_at = excluded.updated_at;

    v_mission_completed := p_correct and (
      (p_mission_id = 1 and p_stage_key = 'identity') or
      (p_mission_id = 2 and p_stage_key = 'secure') or
      (p_mission_id = 3 and p_stage_key = 'decision') or
      (p_mission_id = 5 and p_stage_key = 'decision')
    );
    insert into public.mission_results (
      player_id, mission_id, completed, attempts, score, completed_at
    ) values (
      p_player_id, p_mission_id, v_mission_completed, 1, v_stage_score,
      case when v_mission_completed then now() else null end
    )
    on conflict (player_id, mission_id) do update
      set completed = public.mission_results.completed or excluded.completed,
          attempts = public.mission_results.attempts + 1,
          score = public.mission_results.score + excluded.score,
          completed_at = coalesce(public.mission_results.completed_at, excluded.completed_at);
  end if;

  select * into v_mission from public.mission_results
  where player_id = p_player_id and mission_id = p_mission_id;
  select coalesce(sum(score), 0)::integer into v_total_score
  from public.mission_results where player_id = p_player_id and completed;
  select coalesce(array_agg(mission_id order by mission_id), '{}'::integer[])
    into v_completed_ids from public.mission_results
    where player_id = p_player_id and completed;
  select coalesce(jsonb_object_agg(mission_id::text, score), '{}'::jsonb)
    into v_scores from public.mission_results where player_id = p_player_id and completed;

  return jsonb_build_object(
    'correct', v_result_correct,
    'attempts', v_attempts,
    'mission_completed', v_mission.completed,
    'stage_score', v_stage_score,
    'mission_score', v_mission.score,
    'total_score', v_total_score,
    'completed_mission_ids', v_completed_ids,
    'mission_scores', v_scores
  );
end;
$$;

revoke execute on function public.record_mission_stage_attempt(bigint, integer, text, boolean)
  from public, anon, authenticated;
grant execute on function public.record_mission_stage_attempt(bigint, integer, text, boolean)
  to service_role;

notify pgrst, 'reload schema';
