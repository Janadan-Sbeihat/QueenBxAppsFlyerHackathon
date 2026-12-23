-- Request rate limits for the public API (player creation and Safi's OpenAI hints).
-- Vercel runs the API as short-lived functions, so the counters live here, not in memory.
-- Additive and safe to run again.

create table if not exists public.rate_limit_hits (
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, window_start)
);

alter table public.rate_limit_hits enable row level security;
grant select, insert, update, delete on public.rate_limit_hits to service_role;

-- Counts one hit in every bucket (fixed time windows) and returns the first bucket
-- that is over its limit, or null when the request is allowed.
create or replace function public.hit_rate_limits(p_buckets text[], p_limits integer[], p_windows integer[])
returns text
language plpgsql
set search_path = ''
as $$
declare
  i integer;
  v_window timestamptz;
  v_hits integer;
  v_blocked text;
begin
  if pg_catalog.cardinality(p_buckets) <> pg_catalog.cardinality(p_limits)
     or pg_catalog.cardinality(p_buckets) <> pg_catalog.cardinality(p_windows) then
    raise exception 'rate limit arrays must have the same length';
  end if;

  for i in 1 .. pg_catalog.cardinality(p_buckets) loop
    v_window := pg_catalog.to_timestamp(
      pg_catalog.floor(extract(epoch from pg_catalog.now()) / p_windows[i]) * p_windows[i]
    );

    insert into public.rate_limit_hits as r (bucket, window_start, hits)
    values (p_buckets[i], v_window, 1)
    on conflict (bucket, window_start) do update set hits = r.hits + 1
    returning r.hits into v_hits;

    -- Drop this bucket's finished windows so the table stays small.
    delete from public.rate_limit_hits
    where bucket = p_buckets[i] and window_start < v_window;

    if v_hits > p_limits[i] and v_blocked is null then
      v_blocked := p_buckets[i];
    end if;
  end loop;

  return v_blocked;
end;
$$;

revoke execute on function public.hit_rate_limits(text[], integer[], integer[]) from public, anon, authenticated;
grant execute on function public.hit_rate_limits(text[], integer[], integer[]) to service_role;
