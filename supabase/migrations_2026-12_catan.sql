-- Catan (run once in the Supabase SQL editor)
--
-- Adds the Catan game if it doesn't exist yet. Scores are victory points
-- (highest wins); the Cities & Knights expansion is stored per session in
-- sessions.expansions as "cities_knights" (no schema change needed).
--
-- This only inserts one row into public.games. It never updates or deletes
-- existing rows, and running it again does nothing.

insert into public.games (name, scoring_type, custom_fields)
select 'Catan', 'high_wins', '[]'::jsonb
where not exists (select 1 from public.games where lower(name) = 'catan');
