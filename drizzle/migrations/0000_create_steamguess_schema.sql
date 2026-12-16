create type public.app_role as enum ('admin', 'user');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Users can read their own roles" on public.user_roles
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

-- The first signed-in user may claim the admin role; afterwards this is a no-op.
create or replace function public.claim_first_admin()
returns boolean language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return false; end if;
  perform pg_advisory_xact_lock(4711001);
  if exists (select 1 from public.user_roles where role = 'admin') then
    return exists (select 1 from public.user_roles where user_id = uid and role = 'admin');
  end if;
  insert into public.user_roles (user_id, role) values (uid, 'admin');
  return true;
end $$;
revoke execute on function public.claim_first_admin() from public, anon;
grant execute on function public.claim_first_admin() to authenticated;

create table public.games (
  app_id integer primary key,
  name text not null,
  tier text not null default 'popular',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
grant all on public.games to service_role;
alter table public.games enable row level security;

create table public.daily_games (
  game_date date primary key,
  app_id integer not null,
  name text not null,
  source text not null default 'auto',
  reviews jsonb,
  created_at timestamptz not null default now()
);
create index daily_games_app_id_idx on public.daily_games (app_id);
grant all on public.daily_games to service_role;
alter table public.daily_games enable row level security;

create table public.player_games (
  player_id uuid not null,
  game_date date not null,
  guesses jsonb not null default '[]'::jsonb,
  guess_count integer not null default 0,
  status text not null default 'playing',
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (player_id, game_date)
);
grant all on public.player_games to service_role;
alter table public.player_games enable row level security;

create table public.player_stats (
  player_id uuid primary key,
  played integer not null default 0,
  won integer not null default 0,
  current_streak integer not null default 0,
  max_streak integer not null default 0,
  last_played_date date,
  distribution jsonb not null default '[0,0,0,0,0,0]'::jsonb,
  updated_at timestamptz not null default now()
);
grant all on public.player_stats to service_role;
alter table public.player_stats enable row level security;