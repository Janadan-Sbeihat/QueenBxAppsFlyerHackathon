-- Cyber Escape schema. Run once in the Supabase SQL Editor.

create table public.players (
  id bigint generated always as identity primary key,
  nickname text not null check (char_length(nickname) between 1 and 20),
  created_at timestamptz not null default now()
);

create table public.mission_results (
  id bigint generated always as identity primary key,
  player_id bigint not null references public.players(id) on delete cascade,
  mission_id integer not null check (mission_id between 1 and 5),
  completed boolean not null default false,
  attempts integer not null default 0,
  completed_at timestamptz,
  unique (player_id, mission_id)
);

-- RLS with no policies: only the backend's secret key can access the tables.
alter table public.players enable row level security;
alter table public.mission_results enable row level security;

-- New Supabase projects don't grant the API roles access to tables created in SQL.
grant select, insert, update, delete on public.players, public.mission_results to service_role;

-- Records one attempt atomically (no race between reading and updating).
create function public.record_mission_attempt(p_player_id bigint, p_mission_id integer, p_correct boolean)
returns public.mission_results
language sql
set search_path = ''
as $$
  insert into public.mission_results as r (player_id, mission_id, completed, attempts, completed_at)
  values (p_player_id, p_mission_id, p_correct, 1, case when p_correct then now() end)
  on conflict (player_id, mission_id) do update
    set attempts     = r.attempts + 1,
        completed    = r.completed or excluded.completed,
        completed_at = coalesce(r.completed_at, excluded.completed_at)
  returning *;
$$;

revoke execute on function public.record_mission_attempt from public, anon, authenticated;
grant execute on function public.record_mission_attempt to service_role;

-- Mission 4 chat session. Safe to run again on a database that already has the tables above.
create table if not exists public.mission_sessions (
  id bigint generated always as identity primary key,
  player_id bigint not null references public.players(id) on delete cascade,
  mission_id integer not null default 4 check (mission_id = 4),
  current_round text not null default 'phone' check (current_round in ('phone', 'school', 'done')),
  phone_resolved boolean not null default false,
  school_resolved boolean not null default false,
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (player_id, mission_id)
);

alter table public.mission_sessions enable row level security;
grant select, insert, update, delete on public.mission_sessions to service_role;
