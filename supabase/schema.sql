-- =====================================================================
-- Bragboard database schema
-- Run this whole file once in the Supabase SQL Editor (it is idempotent:
-- safe to run again, it will not duplicate seed data).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Admin: exactly one admin user is allowed to write.
-- Set it with:  insert into public.app_admin (user_id) values ('<your-auth-user-uuid>');
-- ---------------------------------------------------------------------
create table if not exists public.app_admin (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null
);

-- No policies on app_admin: the API cannot read or change it. Only
-- the SQL editor (postgres role) and the security-definer function below can.
alter table public.app_admin enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.app_admin a where a.user_id = auth.uid()
  );
$$;

grant execute on function public.is_admin() to anon, authenticated;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  color text not null default '#8b5cf6',
  emoji text not null default '🎲', -- unused: the app no longer reads or writes it (kept for old data and imports)
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  scoring_type text not null default 'high_wins'
    check (scoring_type in ('high_wins', 'low_wins', 'win_loss', 'coop')),
  image_url text,
  custom_fields jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete restrict,
  played_at date not null default current_date,
  notes text,
  coop_won boolean,
  expansions jsonb not null default '[]'::jsonb, -- expansion ids, e.g. ["adventuring_party"]
  game_options jsonb not null default '{}'::jsonb, -- per-game options, e.g. Root: {"map": "fall", "end": "points"}
  created_at timestamptz not null default now()
);

-- Databases created before expansions existed.
alter table public.sessions add column if not exists expansions jsonb not null default '[]'::jsonb;
-- Databases created before game options existed.
alter table public.sessions add column if not exists game_options jsonb not null default '{}'::jsonb;

create table if not exists public.session_players (
  session_id uuid not null references public.sessions(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete restrict,
  score numeric,
  is_winner boolean not null default false,
  rank int,
  custom_values jsonb not null default '{}'::jsonb,
  primary key (session_id, player_id)
);

create index if not exists sessions_game_idx on public.sessions (game_id);
create index if not exists sessions_played_at_idx on public.sessions (played_at);
create index if not exists session_players_player_idx on public.session_players (player_id);

-- ---------------------------------------------------------------------
-- Table privileges for the API roles. Newer Supabase projects don't grant
-- these automatically. RLS below still decides which rows each role may touch.
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select on public.players, public.games, public.sessions, public.session_players to anon, authenticated;
grant insert, update, delete on public.players, public.games, public.sessions, public.session_players to authenticated;

-- ---------------------------------------------------------------------
-- Row Level Security: everyone can read, only the admin can write.
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['players', 'games', 'sessions', 'session_players'] loop
    execute format('alter table public.%I enable row level security', t);

    execute format('drop policy if exists "%s_select_all" on public.%I', t, t);
    execute format('drop policy if exists "%s_insert_admin" on public.%I', t, t);
    execute format('drop policy if exists "%s_update_admin" on public.%I', t, t);
    execute format('drop policy if exists "%s_delete_admin" on public.%I', t, t);

    execute format('create policy "%s_select_all" on public.%I for select to anon, authenticated using (true)', t, t);
    execute format('create policy "%s_insert_admin" on public.%I for insert to authenticated with check (public.is_admin())', t, t);
    execute format('create policy "%s_update_admin" on public.%I for update to authenticated using (public.is_admin()) with check (public.is_admin())', t, t);
    execute format('create policy "%s_delete_admin" on public.%I for delete to authenticated using (public.is_admin())', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- save_session: create or update a session and its players in one
-- transaction. Runs with the caller's rights, so RLS still applies.
--   p_session: {id?, game_id, played_at, notes, coop_won, expansions?, game_options?}
--              (expansions missing or not an array = [];
--               game_options missing or not an object = {})
--   p_players: [{player_id, score, is_winner, rank, custom_values}]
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

-- ---------------------------------------------------------------------
-- Seed games
-- ---------------------------------------------------------------------
insert into public.games (name, scoring_type, custom_fields) values
  ('Clank!', 'high_wins', '[
    {"key": "escaped", "label": "Escaped", "type": "boolean"},
    {"key": "knocked_out_in_depths", "label": "Knocked out in the depths", "type": "boolean"},
    {"key": "mastery_token", "label": "Mastery token", "type": "boolean"}
  ]'::jsonb),
  ('Clank! Catacombs', 'high_wins', '[
    {"key": "escaped", "label": "Escaped", "type": "boolean"},
    {"key": "knocked_out_in_depths", "label": "Knocked out in the depths", "type": "boolean"},
    {"key": "mastery_token", "label": "Mastery token", "type": "boolean"}
  ]'::jsonb),
  ('Ticket to Ride', 'high_wins', '[]'::jsonb),
  ('Four Souls', 'win_loss', '[]'::jsonb)
on conflict (name) do nothing;

-- Catan (Cities & Knights is stored per session in sessions.expansions as "cities_knights").
-- Skipped when a game named Catan already exists, whatever its capitalisation.
insert into public.games (name, scoring_type, custom_fields)
select 'Catan', 'high_wins', '[]'::jsonb
where not exists (select 1 from public.games where lower(name) = 'catan');

-- Root (factions per player in custom_values; map and ending in sessions.game_options).
-- Skipped when a game named Root already exists, whatever its capitalisation.
insert into public.games (name, scoring_type, custom_fields)
select 'Root', 'high_wins', '[]'::jsonb
where not exists (select 1 from public.games where lower(name) = 'root');
