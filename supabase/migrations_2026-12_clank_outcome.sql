-- Clank! outcome (run once in the Supabase SQL editor)
-- Every Clank! player now ends the game in exactly one way, stored as
-- custom_values.outcome = 'escaped' | 'rescued' | 'depths'.
-- This fills it in for old plays and makes the booleans agree with it
-- (mastery_token always equals escaped). Safe to run more than once.
--
-- "Clank! games" = games whose custom fields include both "escaped" and
-- "knocked_out_in_depths" (the same rule the app uses).

-- 1. Fill in the outcome from the old booleans, for entries that have any Clank! value.
--    Knocked out in the depths wins over escaped, as in the app.
update public.session_players sp
set custom_values = sp.custom_values || jsonb_build_object(
  'outcome',
  case
    when sp.custom_values->'knocked_out_in_depths' = 'true'::jsonb then 'depths'
    when sp.custom_values->'escaped' = 'true'::jsonb then 'escaped'
    else 'rescued'
  end
)
from public.sessions s
join public.games g on g.id = s.game_id
where s.id = sp.session_id
  and g.custom_fields @> '[{"key": "escaped"}]'::jsonb
  and g.custom_fields @> '[{"key": "knocked_out_in_depths"}]'::jsonb
  and sp.custom_values ?| array['escaped', 'knocked_out_in_depths', 'mastery_token']
  and coalesce(sp.custom_values->>'outcome', '') not in ('escaped', 'rescued', 'depths');

-- 2. Make the booleans match the outcome: mastery_token = escaped.
update public.session_players sp
set custom_values = sp.custom_values || jsonb_build_object(
  'escaped', sp.custom_values->>'outcome' = 'escaped',
  'knocked_out_in_depths', sp.custom_values->>'outcome' = 'depths',
  'mastery_token', sp.custom_values->>'outcome' = 'escaped'
)
from public.sessions s
join public.games g on g.id = s.game_id
where s.id = sp.session_id
  and g.custom_fields @> '[{"key": "escaped"}]'::jsonb
  and g.custom_fields @> '[{"key": "knocked_out_in_depths"}]'::jsonb
  and sp.custom_values->>'outcome' in ('escaped', 'rescued', 'depths');

-- 3. Entries that could not be classified (no Clank! value at all).
--    Open each in the app, pick Escaped / Rescued / Depths and press "Save changes".
select sp.session_id, s.played_at, g.name as game, pl.name as player, sp.score, sp.custom_values
from public.session_players sp
join public.sessions s on s.id = sp.session_id
join public.games g on g.id = s.game_id
join public.players pl on pl.id = sp.player_id
where g.custom_fields @> '[{"key": "escaped"}]'::jsonb
  and g.custom_fields @> '[{"key": "knocked_out_in_depths"}]'::jsonb
  and coalesce(sp.custom_values->>'outcome', '') not in ('escaped', 'rescued', 'depths')
order by s.played_at, g.name, pl.name;
