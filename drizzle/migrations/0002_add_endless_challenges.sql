alter table public.endless_rounds add column challenge_id uuid;
create index endless_rounds_player_challenge_idx on public.endless_rounds (player_id, challenge_id);