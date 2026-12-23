"""Apply schema and migrations to the isolated local Postgres database."""

from pathlib import Path
import os
import sys

import psycopg

ROOT = Path(__file__).resolve().parents[1]
DSN = os.getenv("LOCAL_DATABASE_URL", "postgresql://cyber@127.0.0.1:55432/cyber_escape")

ROLE_SQL = """
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin;
  end if;
end;
$$;
"""


def main() -> None:
    files = [ROOT / "supabase" / "schema.sql"]
    files.extend(sorted((ROOT / "supabase" / "migrations").glob("*.sql")))
    with psycopg.connect(DSN, autocommit=True) as conn:
        conn.execute(ROLE_SQL)
        applied = {
            row[0]
            for row in conn.execute(
                "select filename from public.schema_migrations"
            ).fetchall()
        } if conn.execute("select to_regclass('public.schema_migrations')").fetchone()[0] else set()
        if not applied:
            conn.execute(
                """
                create table if not exists public.schema_migrations (
                  filename text primary key,
                  applied_at timestamptz not null default now()
                )
                """
            )
        for path in files:
            if path.name in applied:
                print(f"skip {path.name}")
                continue
            if path.name == "0006_mission4_score_backfill.sql":
                print(f"skip {path.name} (proposed data repair)")
                continue
            print(f"apply {path.name}")
            conn.execute(path.read_text())
            conn.execute(
                "insert into public.schema_migrations (filename) values (%s) on conflict do nothing",
                (path.name,),
            )
    print("local database ready")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(error, file=sys.stderr)
        sys.exit(1)
