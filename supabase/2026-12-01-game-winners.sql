-- ==============================================================================
-- BAIA CAFE: GAME WINNERS (2026-12-01)
-- Paste into Supabase Dashboard -> SQL Editor -> Run. Safe to re-run.
--
-- Winners of the Pasko Speedrun in "BAIA: Brew of Burias" (the first 5 people to finish
-- the game win a drink). The game's server (Convex) sends each winner to
-- /api/game-winner, signed with GAME_WINNER_SECRET; that endpoint writes here with the
-- service role. Staff see them on /admin/winners/ and mark the drink as given.
--
-- RLS is on with no policies: nobody reaches this table from a browser, only the
-- service role used by the two API endpoints.
-- ==============================================================================

begin;

create table if not exists public.game_winners (
  id uuid primary key default gen_random_uuid(),
  -- The game's own id for the finish, so a re-sent winner updates its row.
  convex_id text not null unique,
  -- 1..5 while a winner; null once released (fake run, no-show, same person twice).
  place int check (place is null or place between 1 and 5),
  status text not null default 'winner' check (status in ('winner', 'released')),
  released_reason text,
  first_name text not null,
  last_name text not null,
  name text not null,
  email text not null,
  -- The code the winner shows at the counter (PASKO-XXXX-XXXX).
  claim_code text not null unique,
  prize text not null,
  claim_by timestamptz not null,
  run_seconds int not null,
  level_times int[] not null default '{}',
  -- The halfway timing mat (end of Day 4 of 8): run time there, and when the game server stamped it.
  -- Like a marathon split: a finish only counts if the run passed halfway.
  halfway_seconds int,
  halfway_at timestamptz,
  finished_at timestamptz not null,
  claimed_at timestamptz not null,
  -- Set by staff on /admin/winners/ when the drink is handed over.
  redeemed_at timestamptz,
  redeemed_note text,
  received_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- For a table made by an earlier copy of this script.
alter table public.game_winners add column if not exists halfway_seconds int;
alter table public.game_winners add column if not exists halfway_at timestamptz;

create index if not exists game_winners_finished_at_idx on public.game_winners (finished_at);

alter table public.game_winners enable row level security;
-- Deliberately no policies: service role only.

commit;
