-- Clank! cleanup (run once in the Supabase SQL editor)

-- 1. Remove the "Artifact value" field from every game that has it.
update public.games
set custom_fields = coalesce((
  select jsonb_agg(f)
  from jsonb_array_elements(custom_fields) f
  where f->>'key' <> 'artifact_value'
), '[]'::jsonb)
where custom_fields @> '[{"key": "artifact_value"}]'::jsonb;

-- 2. Drop the stored artifact values from logged plays.
update public.session_players
set custom_values = custom_values - 'artifact_value'
where custom_values ? 'artifact_value';

-- 3. List past plays where a player was knocked out in the depths but has a score above 0.
--    Open each in the app and press "Save changes": the score becomes 0 and ranks/winners are recomputed.
select sp.session_id, s.played_at, g.name as game, pl.name as player, sp.score
from public.session_players sp
join public.sessions s on s.id = sp.session_id
join public.games g on g.id = s.game_id
join public.players pl on pl.id = sp.player_id
where (sp.custom_values->>'knocked_out_in_depths')::boolean is true
  and coalesce(sp.score, 0) <> 0
order by s.played_at;
