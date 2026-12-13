-- Root (run once in the Supabase SQL editor)
--
-- 1. Adds sessions.game_options (per-session options of a game; Root stores
--    { "map": "fall", "end": "points" | "dominance" | "coalition" }).
--    Existing sessions get the default {}.
-- 2. Replaces save_session with the same signature save_session(jsonb, jsonb)
--    and the same behavior as before, plus game_options (missing or not an
--    object = {}). Old clients that don't send game_options keep working.
-- 3. Adds the Root game if no game named Root exists yet.
--
-- This only adds things: it never updates or deletes existing rows, and
-- running it again changes nothing.

alter table public.sessions add column if not exists game_options jsonb not null default '{}'::jsonb;

create or replace function public.save_session(p_session jsonb, p_players jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid;
  v_expansions jsonb := case
    when jsonb_typeof(p_session->'expansions') = 'array' then p_session->'expansions'
    else '[]'::jsonb
  end;
  v_game_options jsonb := case
    when jsonb_typeof(p_session->'game_options') = 'object' then p_session->'game_options'
    else '{}'::jsonb
  end;
begin
  if not public.is_admin() then
    raise exception 'Only the admin can save sessions' using errcode = '42501';
  end if;

  v_id := nullif(p_session->>'id', '')::uuid;

  if v_id is null then
    insert into public.sessions (game_id, played_at, notes, coop_won, expansions, game_options)
    values (
      (p_session->>'game_id')::uuid,
      coalesce((p_session->>'played_at')::date, current_date),
      nullif(p_session->>'notes', ''),
      (p_session->>'coop_won')::boolean,
      v_expansions,
      v_game_options
    )
    returning id into v_id;
  else
    update public.sessions set
      game_id = (p_session->>'game_id')::uuid,
      played_at = coalesce((p_session->>'played_at')::date, current_date),
      notes = nullif(p_session->>'notes', ''),
      coop_won = (p_session->>'coop_won')::boolean,
      expansions = v_expansions,
      game_options = v_game_options
    where id = v_id;
    delete from public.session_players where session_id = v_id;
  end if;

  insert into public.session_players (session_id, player_id, score, is_winner, rank, custom_values)
  select
    v_id,
    (p->>'player_id')::uuid,
    (p->>'score')::numeric,
    coalesce((p->>'is_winner')::boolean, false),
    (p->>'rank')::int,
    coalesce(p->'custom_values', '{}'::jsonb)
  from jsonb_array_elements(p_players) as p;

  return v_id;
end;
$$;

grant execute on function public.save_session(jsonb, jsonb) to authenticated;

-- Root: factions and Vagabond characters are stored per player in
-- session_players.custom_values (root_faction, root_vagabond).
insert into public.games (name, scoring_type, custom_fields)
select 'Root', 'high_wins', '[]'::jsonb
where not exists (select 1 from public.games where lower(name) = 'root');

-- Let the API see the new column right away.
notify pgrst, 'reload schema';
