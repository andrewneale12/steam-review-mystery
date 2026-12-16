create table public.endless_rounds (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null,
  app_id integer not null,
  name text not null,
  reviews jsonb not null,
  guesses jsonb not null default '[]'::jsonb,
  guess_count integer not null default 0,
  status text not null default 'playing',
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create index endless_rounds_player_created_idx on public.endless_rounds (player_id, created_at desc);
grant all on public.endless_rounds to service_role;
alter table public.endless_rounds enable row level security;

alter table public.games
  add column reviews jsonb,
  add column reviews_fetched_at timestamptz;

alter table public.player_stats
  add column endless_played integer not null default 0,
  add column endless_won integer not null default 0,
  add column endless_streak integer not null default 0,
  add column endless_max_streak integer not null default 0;