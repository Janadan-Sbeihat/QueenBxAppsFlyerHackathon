-- Proposed backfill for players who already completed Mission 4 with score 0.
-- Do not run this on shared Supabase without explicit approval.
-- Safe to run again: only completed Mission 4 rows with score 0 are updated.

begin;

update public.mission_results
set score = 200
where mission_id = 4
  and completed
  and score = 0;

commit;
