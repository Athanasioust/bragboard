-- Clank! expansions (run once in the Supabase SQL editor, after the outcome migration)
-- Adds sessions.expansions and teaches save_session to store it.
-- Safe to run more than once.

alter table public.sessions add column if not exists expansions jsonb not null default '[]'::jsonb;

-- ---------------------------------------------------------------------
-- save_session: same as before, plus expansions. Old clients that don't
-- send expansions still work: missing or invalid = [].
-- ---------------------------------------------------------------------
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
begin
  if not public.is_admin() then
    raise exception 'Only the admin can save sessions' using errcode = '42501';
  end if;

  v_id := nullif(p_session->>'id', '')::uuid;

  if v_id is null then
    insert into public.sessions (game_id, played_at, notes, coop_won, expansions)
    values (
      (p_session->>'game_id')::uuid,
      coalesce((p_session->>'played_at')::date, current_date),
      nullif(p_session->>'notes', ''),
      (p_session->>'coop_won')::boolean,
      v_expansions
    )
    returning id into v_id;
  else
    update public.sessions set
      game_id = (p_session->>'game_id')::uuid,
      played_at = coalesce((p_session->>'played_at')::date, current_date),
      notes = nullif(p_session->>'notes', ''),
      coop_won = (p_session->>'coop_won')::boolean,
      expansions = v_expansions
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

-- Let the API see the new column right away.
notify pgrst, 'reload schema';
