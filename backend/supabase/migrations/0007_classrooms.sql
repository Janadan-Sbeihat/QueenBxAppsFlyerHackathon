-- Cyber Escape for Schools: teacher accounts, classes, memberships,
-- mission starts, and explicit Safi hint requests.
-- Run after 0005_mission4_scoring.sql. Additive and safe to run again.
-- Does not truncate or rewrite existing player progress.

begin;

alter table public.players
  add column if not exists play_mode text not null default 'solo';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.players'::regclass
      and conname = 'players_play_mode_check'
  ) then
    alter table public.players
      add constraint players_play_mode_check check (play_mode in ('solo', 'class'));
  end if;
end;
$$;

create table if not exists public.teachers (
  id bigint generated always as identity primary key,
  email text not null,
  display_name text not null check (char_length(display_name) between 1 and 40),
  password_hash text not null,
  created_at timestamptz not null default now(),
  unique (email)
);

create table if not exists public.teacher_sessions (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  teacher_id bigint not null references public.teachers(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists teacher_sessions_teacher_id_idx
  on public.teacher_sessions(teacher_id);

create table if not exists public.classes (
  id bigint generated always as identity primary key,
  teacher_id bigint not null references public.teachers(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 60),
  join_code text not null check (join_code ~ '^[A-Z0-9]{6}$'),
  join_code_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (join_code)
);
create index if not exists classes_teacher_id_idx on public.classes(teacher_id);

create table if not exists public.class_memberships (
  id bigint generated always as identity primary key,
  class_id bigint not null references public.classes(id) on delete cascade,
  player_id bigint not null references public.players(id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 20),
  joined_at timestamptz not null default now(),
  unique (player_id),
  unique (class_id, player_id)
);
create index if not exists class_memberships_class_id_idx
  on public.class_memberships(class_id);

create table if not exists public.class_join_requests (
  request_id uuid primary key,
  class_id bigint not null references public.classes(id) on delete cascade,
  player_id bigint not null references public.players(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists class_join_requests_player_id_idx
  on public.class_join_requests(player_id);

create table if not exists public.mission_starts (
  player_id bigint not null references public.players(id) on delete cascade,
  mission_id integer not null check (mission_id between 1 and 5),
  started_at timestamptz not null default now(),
  primary key (player_id, mission_id)
);

create table if not exists public.safi_hint_requests (
  player_id bigint not null references public.players(id) on delete cascade,
  request_id uuid not null,
  mission_id integer not null check (mission_id between 1 and 5),
  created_at timestamptz not null default now(),
  primary key (player_id, request_id)
);
create index if not exists safi_hint_requests_player_mission_idx
  on public.safi_hint_requests(player_id, mission_id);

alter table public.teachers enable row level security;
alter table public.teacher_sessions enable row level security;
alter table public.classes enable row level security;
alter table public.class_memberships enable row level security;
alter table public.class_join_requests enable row level security;
alter table public.mission_starts enable row level security;
alter table public.safi_hint_requests enable row level security;

grant select, insert, update, delete on
  public.teachers,
  public.teacher_sessions,
  public.classes,
  public.class_memberships,
  public.class_join_requests,
  public.mission_starts,
  public.safi_hint_requests
to service_role;

-- Keep the public leaderboard limited to solo players. Class nicknames stay private.
create or replace function public.get_player_leaderboard(p_limit integer default 50)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with totals as (
    select
      p.id as private_sort_id,
      p.nickname,
      coalesce(sum(mr.score) filter (where mr.completed), 0)::integer as total_score,
      (count(mr.mission_id) filter (where mr.completed))::integer as completed_mission_count
    from public.players as p
    left join public.mission_results as mr on mr.player_id = p.id
    where coalesce(p.play_mode, 'solo') = 'solo'
    group by p.id, p.nickname
  ), ranked as (
    select
      private_sort_id,
      nickname,
      total_score,
      completed_mission_count,
      pg_catalog.rank() over (order by total_score desc)::integer as player_rank
    from totals
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'rank', player_rank,
        'nickname', nickname,
        'total_score', total_score,
        'completed_mission_count', completed_mission_count
      )
      order by total_score desc, nickname collate "C", private_sort_id
    ),
    '[]'::jsonb
  )
  from (
    select * from ranked
    order by total_score desc, nickname collate "C", private_sort_id
    limit greatest(1, least(coalesce(p_limit, 50), 100))
  ) as top_players;
$$;
revoke execute on function public.get_player_leaderboard(integer) from public, anon, authenticated;
grant execute on function public.get_player_leaderboard(integer) to service_role;

notify pgrst, 'reload schema';

commit;
